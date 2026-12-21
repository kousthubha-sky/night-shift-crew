import { existsSync } from "node:fs";
import { join } from "node:path";
import { formatDuration, isoLocal, localDate, sleep } from "./clock.js";
import { readJson, writeFileAtomic } from "./fsutil.js";
import { createLogger } from "./logger.js";
import { createStateStore, findResumableShift, newShiftState, shiftDirOf } from "./state.js";
import { prepareExistingRepo, prepareTarget } from "./git.js";
import { ensureDemoTarget } from "./demo.js";
import { createDemoFixer, createTirionFixer, runTestCommand } from "./fixers.js";
import { createModel, reviewerSpec, triageSpec } from "./agents.js";
import { fetchSonarIssues, loadFixtureIssues } from "./sonar.js";
import { checkpointPathOf, issueWorkflow, runOrResume, triageWorkflow } from "./workflows.js";
import { issueTools, triageTools } from "./tools.js";
import { renderReport } from "./report.js";

function freshShiftId(runsDir) {
  const date = localDate();
  for (let n = 1; ; n += 1) {
    const id = n === 1 ? date : `${date}-${n}`;
    if (!existsSync(shiftDirOf(runsDir, id))) return id;
  }
}

function describeResumePoint(state, shiftDir) {
  const active = state.order.map((key) => state.issues[key]).find((entry) => entry.status === "in_progress");
  if (!state.triage.done) return "resumed before triage finished";
  if (!active) return "resumed between issues";
  const saved = readJson(checkpointPathOf(shiftDir, active.issue.key));
  const next = saved?.checkpoint.nextNodeIds.join(", ") || "fix";
  return `resumed ${active.issue.key} from its checkpoint, next step: ${next}`;
}

async function prepareGit(config, branch) {
  if (config.demo) {
    await ensureDemoTarget(config.targetDir);
    return prepareExistingRepo({ dir: config.targetDir, branch, defaultBranch: "main" });
  }
  return prepareTarget({ repoUrl: config.target.repoUrl, defaultBranch: config.target.defaultBranch, dir: config.targetDir, branch });
}

/** Open (or resume) a shift and build everything the workflows need. */
export async function openShift(config) {
  const resumable = findResumableShift(config.runsDir);
  const shiftId = resumable?.shiftId ?? freshShiftId(config.runsDir);
  const shiftDir = shiftDirOf(config.runsDir, shiftId);
  const log = createLogger(shiftDir, { quiet: config.quiet });
  const branch = `night-shift/${shiftId}`;
  const targetLabel = config.demo ? "demo-target" : config.target.repoUrl.replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "");
  const store = createStateStore(shiftDir, newShiftState({ shiftId, shiftMs: config.shiftMs, branch, targetLabel, targetPath: config.demo ? "work/demo-target" : "work/target", demo: config.demo }));
  if (resumable) {
    const resumedFrom = describeResumePoint(store.state, shiftDir);
    store.update((state) => { state.restarts.push({ at: isoLocal(), resumedFrom }); });
    log("crew", "restart", `restart #${store.state.restarts.length}: ${resumedFrom}`);
  } else {
    log("crew", "start", `shift ${shiftId} started on ${targetLabel}, ends in ${formatDuration(config.shiftMs)}, branch ${branch}`);
  }
  const git = await prepareGit(config, branch);
  const fixer = config.demo ? createDemoFixer({ slowMs: config.demoSlowFixMs }) : createTirionFixer(config.tirion);
  const model = createModel(config);
  const loadIssues = config.demo
    ? async () => loadFixtureIssues(join(config.root, "fixtures", "sample-issues.json"))
    : () => fetchSonarIssues(config.sonar);
  return { config, shiftDir, log, store, git, fixer, model, loadIssues };
}

export function writeReport(ctx) {
  writeFileAtomic(join(ctx.shiftDir, "morning-report.md"), renderReport(ctx.store.state));
}

async function runTriage(ctx) {
  const agent = triageSpec(ctx.model.id);
  await runOrResume({
    workflow: triageWorkflow(agent), agent, tools: triageTools(ctx), model: ctx.model,
    input: { shiftId: ctx.store.state.shiftId }, checkpointPath: checkpointPathOf(ctx.shiftDir, "_triage"), log: ctx.log
  });
}

async function workIssue(ctx, entry) {
  const key = entry.issue.key;
  if (entry.status === "queued") {
    ctx.store.setIssue(key, { status: "in_progress", baseCommit: await ctx.git.headSha(), startedAt: isoLocal() });
  }
  const { baseCommit } = ctx.store.issue(key);
  const agent = reviewerSpec(ctx.model.id);
  try {
    const out = await runOrResume({
      workflow: issueWorkflow(agent), agent, tools: issueTools(ctx), model: ctx.model,
      input: { issueKey: key, baseCommit }, checkpointPath: checkpointPathOf(ctx.shiftDir, key), log: ctx.log
    });
    ctx.store.setIssue(key, { status: out.kept ? "kept" : "reverted", reason: out.reason, commit: out.commit, finishedAt: isoLocal() });
    ctx.log("crew", out.kept ? "kept" : "reverted", out.kept ? `kept ${key} as commit ${out.commit}` : `reverted ${key}: ${out.reason}`, { issueKey: key });
  } catch (error) {
    await ctx.git.resetTo(baseCommit).catch(() => undefined);
    ctx.store.setIssue(key, { status: "failed", reason: error.message, finishedAt: isoLocal() });
    ctx.log("crew", "failed", `${key} failed and was rolled back: ${error.message}`, { issueKey: key });
  }
  writeReport(ctx);
}

async function revertUntilGreen(ctx) {
  const kept = ctx.store.state.order.map((key) => ctx.store.state.issues[key]).filter((e) => e.status === "kept").reverse();
  for (const entry of kept) {
    await ctx.git.revertCommit(entry.commit, `revert: ${entry.issue.key} broke the full suite [night-shift patrol]`);
    const tests = await runTestCommand({ testCmd: ctx.config.target.testCmd, cwd: ctx.git.cwd, timeoutMs: ctx.config.target.testTimeoutMs });
    if (tests.passed) {
      ctx.store.setIssue(entry.issue.key, { status: "reverted", reason: "broke the full suite together with later fixes; reverted on patrol" });
      ctx.store.update((state) => { state.needsYou.push(`${entry.issue.key} passed alone but broke the suite with later fixes. Reverted; worth a look.`); });
      ctx.log("patrol", "repaired", `suite green again after reverting ${entry.issue.key}`);
      return;
    }
  }
  ctx.store.update((state) => { state.needsYou.push("The full suite is red on the branch and reverting the night's fixes didn't fix it."); });
}

async function patrol(ctx) {
  const tests = await runTestCommand({ testCmd: ctx.config.target.testCmd, cwd: ctx.git.cwd, timeoutMs: ctx.config.target.testTimeoutMs });
  ctx.store.update((state) => {
    state.testRuns += 1;
    state.patrols.push({ at: isoLocal(), passed: tests.passed, durationMs: tests.durationMs });
  });
  ctx.log("patrol", "patrol", `patrol: full test suite on ${ctx.store.state.branch} ${tests.passed ? "passed" : "FAILED"} (${(tests.durationMs / 1000).toFixed(1)}s)`);
  if (!tests.passed) await revertUntilGreen(ctx);
  writeReport(ctx);
}

/** Run the tests once before touching anything: if they already fail, no fix can be judged. */
async function checkBaseline(ctx) {
  const tests = await runTestCommand({ testCmd: ctx.config.target.testCmd, cwd: ctx.git.cwd, timeoutMs: ctx.config.target.testTimeoutMs });
  ctx.store.update((state) => {
    state.testRuns += 1;
    state.baseline = { passed: tests.passed, at: isoLocal() };
    if (!tests.passed) state.needsYou.push("The tests already fail on the default branch, so no fixes were attempted. Fix the suite first.");
  });
  ctx.log("tests", "baseline", `baseline: tests ${tests.passed ? "pass" : "FAIL"} before any change (${(tests.durationMs / 1000).toFixed(1)}s)`);
}

function summary(ctx) {
  const c = ctx.store.counts();
  const left = formatDuration(Math.max(0, ctx.store.state.endsAtMs - Date.now()));
  return `heartbeat: ${c.kept} kept, ${c.reverted} reverted, ${c.queued + c.in_progress} queued, ${left} left`;
}

function startHeartbeat(ctx) {
  return setInterval(() => {
    ctx.store.update((state) => { state.lastHeartbeat = isoLocal(); });
    ctx.log("crew", "heartbeat", summary(ctx));
  }, ctx.config.heartbeatMs);
}

async function workLoop(ctx, signal) {
  const { config, store } = ctx;
  const waitUntil = (at) => sleep(Math.min(at, store.state.endsAtMs) - Date.now(), signal);
  while (!signal?.aborted && Date.now() < store.state.endsAtMs) {
    const next = store.state.baseline?.passed === false ? undefined : store.nextIssue();
    if (next) {
      const started = Date.now();
      await workIssue(ctx, next);
      await waitUntil(started + config.paceMs);
      continue;
    }
    await patrol(ctx);
    if (config.stopWhenQueueEmpty) break;
    await waitUntil(Date.now() + config.patrolMs);
  }
}

/** Run one shift to its end (or until a stop signal, which leaves it resumable). */
export async function runShift(config, { signal } = {}) {
  const ctx = await openShift(config);
  const heartbeat = startHeartbeat(ctx);
  try {
    if (!ctx.store.state.baseline) await checkBaseline(ctx);
    if (!ctx.store.state.triage.done) await runTriage(ctx);
    await workLoop(ctx, signal);
    if (signal?.aborted) {
      ctx.log("crew", "stopping", "stopping on signal; run npm start to resume this shift");
    } else {
      ctx.store.update((state) => { state.status = "done"; state.endedAt = isoLocal(); state.endedAtMs = Date.now(); });
      ctx.log("crew", "done", `shift ${ctx.store.state.shiftId} finished; morning report written`);
    }
  } catch (error) {
    ctx.store.update((state) => { state.problems.push(`Shift stopped on an error: ${error.message}`); });
    ctx.log("crew", "error", `shift stopped on an error: ${error.message}`);
    throw error;
  } finally {
    clearInterval(heartbeat);
    writeReport(ctx);
  }
  return ctx;
}
