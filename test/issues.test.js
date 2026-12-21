import { test } from "node:test";
import assert from "node:assert/strict";
import { effortMinutes, hardFilter, isTestFile, normalizeIssue } from "../src/issues.js";

const raw = (over) => ({ key: "K", rule: "go:S1", type: "CODE_SMELL", severity: "MINOR", component: "proj:internal/a.go", line: 3, message: "m", effort: "5min", ...over });

test("effort strings become minutes", () => {
  assert.equal(effortMinutes("5min"), 5);
  assert.equal(effortMinutes("1h30min"), 90);
  assert.equal(effortMinutes("1d"), 480);
  assert.equal(effortMinutes(undefined), undefined);
});

test("normalizeIssue strips the project key from the path", () => {
  const issue = normalizeIssue(raw());
  assert.equal(issue.file, "internal/a.go");
  assert.equal(issue.effortMin, 5);
});

test("normalizeIssue reads new-style impacts", () => {
  const issue = normalizeIssue(raw({ severity: undefined, impacts: [{ softwareQuality: "MAINTAINABILITY", severity: "LOW" }] }));
  assert.equal(issue.severity, "LOW");
});

test("hard filter keeps only low-risk code smells and counts the rest", () => {
  const issues = [
    raw({ key: "ok" }),
    raw({ key: "vuln", type: "VULNERABILITY" }),
    raw({ key: "hot", type: "SECURITY_HOTSPOT" }),
    raw({ key: "crit", severity: "CRITICAL" }),
    raw({ key: "slow", effort: "2h" }),
    raw({ key: "data", component: "proj:internal/testdata/x.go" }),
    raw({ key: "bug", type: "BUG", severity: "MAJOR" })
  ].map(normalizeIssue);
  const { kept, dropped } = hardFilter(issues);
  assert.deepEqual(kept.map((i) => i.key), ["ok"]);
  assert.equal(dropped["security issue, needs a human"], 2);
  assert.equal(dropped["severity too high"], 1);
  assert.equal(dropped["effort over 30 min"], 1);
  assert.equal(dropped["generated, vendored or test data"], 1);
  assert.equal(dropped["bug above minor"], 1);
});

test("test files are recognised", () => {
  assert.ok(isTestFile("internal/run_test.go"));
  assert.ok(isTestFile("src/a.test.js"));
  assert.ok(isTestFile("tests/test_app.py"));
  assert.ok(!isTestFile("internal/run.go"));
});
