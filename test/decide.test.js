import { test } from "node:test";
import assert from "node:assert/strict";
import { commitMessage, keepRule } from "../src/decide.js";

const issue = { key: "K1", rule: "go:S1172", file: "internal/run.go" };
const limits = { maxFiles: 3, maxLines: 80 };
const stats = (over) => ({ files: ["internal/run.go"], filesChanged: 1, linesChanged: 4, ...over });
const keep = { verdict: "keep", reason: "safe" };

test("keeps only when tests pass, diff is small and the reviewer agrees", () => {
  assert.deepEqual(keepRule({ issue, testsPassed: true, stats: stats(), verdict: keep, limits }), { keep: true, reason: "safe" });
});

test("each failed condition reverts with its own reason", () => {
  const cases = [
    [{ stats: stats({ files: [], filesChanged: 0, linesChanged: 0 }) }, /no change/],
    [{ testsPassed: false }, /tests failed/],
    [{ stats: stats({ filesChanged: 4, files: ["a", "b", "c", "d"] }) }, /4 files/],
    [{ stats: stats({ linesChanged: 81 }) }, /81 lines/],
    [{ stats: stats({ files: ["internal/run.go", "internal/run_test.go"], filesChanged: 2 }) }, /test file/],
    [{ verdict: { verdict: "revert", reason: "changes behaviour" } }, /reviewer: changes behaviour/]
  ];
  for (const [over, reason] of cases) {
    const result = keepRule({ issue, testsPassed: true, stats: stats(), verdict: keep, limits, ...over });
    assert.equal(result.keep, false);
    assert.match(result.reason, reason);
  }
});

test("editing the test file the issue is in is allowed", () => {
  const inTest = { ...issue, file: "internal/run_test.go" };
  const result = keepRule({ issue: inTest, testsPassed: true, stats: stats({ files: ["internal/run_test.go"] }), verdict: keep, limits });
  assert.equal(result.keep, true);
});

test("commit message carries the issue key", () => {
  assert.equal(commitMessage(issue), "fix(sonar): go:S1172 in internal/run.go [night-shift K1]");
});
