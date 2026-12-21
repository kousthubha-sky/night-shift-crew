import { join } from "node:path";
import { tool } from "@future-agi/omega-core";
import { commitMessage, keepRule } from "./decide.js";
import { RETRYABLE_EXIT, runTestCommand } from "./fixers.js";
import { hardFilter } from "./issues.js";
import { parseTriage, parseVerdict } from "./agents.js";

function describeDropped(dropped) {
  const parts = Object.entries(dropped).map(([reason, count]) => `${count} ${reason}`);
  return parts.length > 0 ? parts.join(", ") : "none";
}

/** Tools for the triage workflow. */
export function triageTools(ctx) {
  const fetchCandidates = tool({
    name: "fetch_candidates",
    description: "Fetch open SonarQube issues for the target and keep only low-risk ones.",
    inputSchema: { shiftId: "string" },
    execute: async () => {
      const issues = await ctx.loadIssues();
      const { kept, dropped } = hardFilter(issues);
      ctx.log("triage", "fetched", `fetched ${issues.length} open issues; ${kept.length} passed the filter; dropped: ${describeDropped(dropped)}`);
      ctx.store.update((state) => { state.triage = { ...state.triage, fetched: issues.length, candidates: kept, dropped }; });
      const brief = kept.map(({ key, rule, file, line, message, severity }) => ({ key, rule, file, line, message, severity }));
      return { count: kept.length, candidatesJson: JSON.stringify(brief) };
    }
  });
  const applyTriage = tool({
    name: "apply_triage",
    description: "Store the triage plan as the night's work queue.",
    inputSchema: { reply: "string" },
    execute: ({ reply }) => applyPlan(ctx, reply)
  });
  return [fetchCandidates, applyTriage];
}

function applyPlan(ctx, reply) {
  const candidates = ctx.store.state.triage.candidates ?? [];
  const { fallback, items } = parseTriage(reply, candidates);
  ctx.store.update((state) => {
    for (const { issue, decision, reason } of items) {
      if (state.issues[issue.key]) continue;
      state.issues[issue.key] = { issue, decision, triageReason: reason, status: decision === "skip" ? "skipped" : "queued", attempts: 0 };
      state.order.push(issue.key);
    }
    state.triage.done = true;
    state.triage.fallback = fallback;
  });
  const fix = items.filter((item) => item.decision === "fix").length;
  ctx.log("triage", "planned", `triage plan: ${fix} to fix, ${items.length - fix} skipped${fallback ? " (reply unreadable, used filter order)" : ""}`);
  return { fix, skip: items.length - fix, fallback };
}

function testsLabel(tests) {
  if (tests.skipped) return "not run";
  return tests.passed ? "passed" : "failed";
}

function reviewPacket(issue, stats, diff, tests) {
  return [
    `Issue ${issue.key}: ${issue.rule} at ${issue.file}:${issue.line ?? "?"}`,
    `Message: ${issue.message}`,
    `Diff: ${stats.filesChanged} file(s), ${stats.linesChanged} line(s) changed`,
    "```diff", diff || "(no change)", "```",
    `Tests: ${testsLabel(tests)}`,
    tests.passed ? "" : `Test output (tail):\n${tests.tail}`
  ].join("\n");
}

/** Tools for the per-issue workflow. Each one is safe to run again after a crash. */
export function issueTools(ctx) {
  const entry = (key) => ctx.store.issue(key);
  const runFixer = tool({
    name: "run_fixer",
    description: "Reset the clone to the issue's base commit, then let the fixer change it.",
    inputSchema: { issueKey: "string", baseCommit: "string" },
    execute: async ({ issueKey, baseCommit }) => {
      const { issue } = entry(issueKey);
      await ctx.git.resetTo(baseCommit);
      ctx.store.setIssue(issueKey, { attempts: (entry(issueKey).attempts ?? 0) + 1 });
      ctx.log("fixer", "fix.started", `${ctx.fixer.name} is fixing ${issueKey} (${issue.rule}) in ${issue.file}:${issue.line ?? "?"}`, { issueKey });
      const promptPath = join(ctx.shiftDir, "prompts", `${issueKey}.md`);
      const result = await ctx.fixer.fix({ issue, cwd: ctx.git.cwd, promptPath });
      ctx.log("fixer", "fix.done", `${ctx.fixer.name} finished ${issueKey}: exit ${result.exitCode}, ${result.outcome}`, { issueKey, exitCode: result.exitCode });
      if (result.exitCode === RETRYABLE_EXIT) throw new Error("provider connection lost, retrying");
      return result;
    }
  });
  const runTests = tool({
    name: "run_tests",
    description: "Run the target's tests and build the reviewer's packet.",
    inputSchema: { issueKey: "string", baseCommit: "string" },
    execute: async ({ issueKey, baseCommit }) => {
      const { issue } = entry(issueKey);
      const stats = await ctx.git.diffStats(baseCommit);
      const tests = await runTestCommand({ testCmd: ctx.config.target.testCmd, cwd: ctx.git.cwd, timeoutMs: ctx.config.target.testTimeoutMs });
      ctx.store.update((state) => { state.testRuns += 1; });
      ctx.log("tests", "tests.done", `tests ${testsLabel(tests)} for ${issueKey} (${stats.filesChanged} file(s), ${stats.linesChanged} line(s) changed)`, { issueKey });
      const diff = await ctx.git.diffText(baseCommit);
      return { passed: String(tests.passed), filesChanged: stats.filesChanged, packet: reviewPacket(issue, stats, diff, tests) };
    }
  });
  const decide = tool({
    name: "decide",
    description: "Keep the fix (commit) or revert it, by the keep rule.",
    inputSchema: { issueKey: "string", baseCommit: "string", review: "string", testsPassed: "string" },
    execute: (args) => decideIssue(ctx, args)
  });
  return [runFixer, runTests, decide];
}

export async function decideIssue(ctx, { issueKey, baseCommit, review, testsPassed }) {
  const { issue } = ctx.store.issue(issueKey);
  const existing = await ctx.git.findCommitWithText(baseCommit, `[night-shift ${issueKey}]`);
  if (existing) return { kept: true, commit: existing, reason: "already committed before a restart" };
  const verdict = parseVerdict(review);
  ctx.log("reviewer", "review", `reviewer on ${issueKey}: ${verdict.verdict}, ${verdict.reason}`, { issueKey, verdict: verdict.verdict });
  const stats = await ctx.git.diffStats(baseCommit);
  const decision = keepRule({ issue, testsPassed: testsPassed === "true", stats, verdict, limits: ctx.config.limits });
  if (!decision.keep) {
    await ctx.git.resetTo(baseCommit);
    return { kept: false, reason: decision.reason };
  }
  const commit = await ctx.git.commitAll(commitMessage(issue));
  return { kept: true, commit, reason: decision.reason };
}
