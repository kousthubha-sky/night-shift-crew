// Pull-the-plug test: start a demo shift, SIGKILL it in the middle of a fix, restart it, and check
// that finished work was not redone, the killed issue resumed from its checkpoint, and every kept
// fix has exactly one commit.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readJson, readJsonLines } from "../src/fsutil.js";
import { runProcess } from "../src/proc.js";
import { sleep } from "../src/clock.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const KILL_DURING = "DEMO-2";

export function startCrew(sandbox, extraEnv = {}) {
  const env = {
    ...process.env, DEMO_MODE: "1", STOP_WHEN_QUEUE_EMPTY: "1", NODE_NO_WARNINGS: "1",
    RUNS_DIR: join(sandbox, "runs"), WORK_DIR: join(sandbox, "work"),
    DEMO_SLOW_FIX_MS: "2500", DEMO_PACE_SECONDS: "0", DEMO_SHIFT_SECONDS: "600", ...extraEnv
  };
  const child = spawn(process.execPath, [join(root, "bin", "night-shift.js"), "start"], { cwd: root, env, stdio: "ignore" });
  const exited = new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
  return { child, exited };
}

const shiftDir = (sandbox) => {
  const runs = join(sandbox, "runs");
  if (!existsSync(runs)) return undefined;
  const id = readdirSync(runs).find((name) => !name.startsWith("."));
  return id ? join(runs, id) : undefined;
};

const events = (sandbox) => {
  const dir = shiftDir(sandbox);
  return dir ? readJsonLines(join(dir, "events.jsonl")) : [];
};

async function waitFor(predicate, timeoutMs, what) {
  for (const started = Date.now(); !predicate(); ) {
    if (Date.now() - started > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

async function commitsFor(sandbox, key) {
  const log = await runProcess("git", ["log", "--all", "--format=%s"], { cwd: join(sandbox, "work", "demo-target") });
  return log.stdout.split("\n").filter((line) => line.includes(`[night-shift ${key}]`)).length;
}

export async function plugTest(sandbox) {
  const first = startCrew(sandbox);
  const fixStarted = (key) => events(sandbox).some((e) => e.event === "fix.started" && e.data?.issueKey === key);
  await waitFor(() => fixStarted(KILL_DURING), 60000, `${KILL_DURING} to reach the fix step`);
  first.child.kill("SIGKILL");
  const killed = await first.exited;

  const second = startCrew(sandbox);
  const ended = await second.exited;
  const all = events(sandbox);
  const state = readJson(join(shiftDir(sandbox), "state.json"));
  const fixRuns = (key) => all.filter((e) => e.event === "fix.started" && e.data?.issueKey === key).length;
  const kept = Object.values(state.issues).filter((entry) => entry.status === "kept").map((entry) => entry.issue.key);
  const commitCounts = await Promise.all(kept.map(async (key) => [key, await commitsFor(sandbox, key)]));
  return {
    killed, ended, state, kept,
    resumeLine: all.find((e) => e.event === "restart")?.message ?? "",
    checks: [
      ["first run was killed mid-fix", killed.signal === "SIGKILL"],
      ["second run finished the shift", ended.code === 0 && state.status === "done"],
      ["one restart recorded, resumed at the killed issue", state.restarts.length === 1 && state.restarts[0].resumedFrom.includes(KILL_DURING)],
      ["DEMO-1 (finished before the kill) was not fixed again", fixRuns("DEMO-1") === 1],
      [`${KILL_DURING} (killed mid-fix) ran the fixer twice, nothing else did`, fixRuns(KILL_DURING) === 2 && ["DEMO-3", "DEMO-4", "DEMO-5"].every((key) => fixRuns(key) === 1)],
      ["exactly one commit per kept fix", commitCounts.every(([, count]) => count === 1)]
    ]
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const sandbox = mkdtempSync(join(tmpdir(), "night-shift-plug-"));
  try {
    const result = await plugTest(sandbox);
    process.stdout.write(`${result.resumeLine}\n`);
    for (const [name, ok] of result.checks) process.stdout.write(`${ok ? "PASS" : "FAIL"}  ${name}\n`);
    process.stdout.write(`\n${readFileSync(join(shiftDir(sandbox), "morning-report.md"), "utf8").split("\n").slice(0, 3).join("\n")}\n`);
    process.exitCode = result.checks.every(([, ok]) => ok) ? 0 : 1;
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
}
