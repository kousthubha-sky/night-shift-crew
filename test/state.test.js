import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStateStore, findResumableShift, newShiftState, shiftDirOf } from "../src/state.js";
import { writeJsonAtomic } from "../src/fsutil.js";
import { renderReport } from "../src/report.js";

const sandbox = () => mkdtempSync(join(tmpdir(), "night-shift-state-"));
const base = (shiftId) => newShiftState({ shiftId, shiftMs: 1000, branch: `night-shift/${shiftId}`, targetLabel: "me/repo", targetPath: "work/target", demo: false });

test("atomic writes leave no temp file behind", () => {
  const dir = sandbox();
  writeJsonAtomic(join(dir, "a.json"), { ok: 1 });
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "a.json"), "utf8")), { ok: 1 });
  assert.equal(existsSync(join(dir, "a.json.tmp")), false);
  rmSync(dir, { recursive: true });
});

test("only a running shift is resumed, newest first", () => {
  const runs = sandbox();
  const done = createStateStore(shiftDirOf(runs, "d1"), base("d1"));
  done.update((s) => { s.status = "done"; });
  createStateStore(shiftDirOf(runs, "d2"), { ...base("d2"), startedAtMs: 1 });
  createStateStore(shiftDirOf(runs, "d3"), { ...base("d3"), startedAtMs: 2 });
  assert.equal(findResumableShift(runs).shiftId, "d3");
  assert.equal(findResumableShift(join(runs, "missing")), undefined);
  rmSync(runs, { recursive: true });
});

test("an issue left in progress comes before queued ones", () => {
  const runs = sandbox();
  const store = createStateStore(shiftDirOf(runs, "s"), base("s"));
  store.update((s) => {
    s.order = ["A", "B", "C"];
    s.issues = { A: { issue: { key: "A" }, status: "kept" }, B: { issue: { key: "B" }, status: "queued" }, C: { issue: { key: "C" }, status: "in_progress" } };
  });
  assert.equal(store.nextIssue().issue.key, "C");
  rmSync(runs, { recursive: true });
});

test("the report admits restarts and lists every outcome", () => {
  const state = {
    ...base("2026-12-22"),
    order: ["A", "B", "C"],
    issues: {
      A: { issue: { key: "A", rule: "go:S1", file: "a.go", line: 1 }, status: "kept", commit: "abc1234", reason: "safe" },
      B: { issue: { key: "B", rule: "go:S2", file: "b.go" }, status: "reverted", reason: "tests failed after the change" },
      C: { issue: { key: "C", rule: "go:S3", file: "c.go" }, status: "skipped", triageReason: "public API" }
    },
    restarts: [{ at: "2026-12-22T22:10:00+05:30", resumedFrom: "resumed B from its checkpoint, next step: fix" }],
    patrols: [{ at: "2026-12-23T04:00:00+05:30", passed: true }],
    triage: { done: true, fetched: 9, candidates: [{}, {}, {}] }
  };
  const report = renderReport(state);
  assert.match(report, /1 fix kept, 1 reverted, 1 thing needs you\. Tests green at 04:00\./);
  assert.match(report, /commit abc1234/);
  assert.match(report, /Restarted at 22:10; resumed B/);
  assert.match(report, /Triage skipped go:S3 in c\.go: public API/);
});
