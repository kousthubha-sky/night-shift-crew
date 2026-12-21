import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchSonarIssues, loadFixtureIssues } from "../src/sonar.js";

const sonar = { host: "https://sonarcloud.io", projectKey: "me_repo", token: "test-value" };

test("pages through SonarQube Cloud issues and sends the token", async () => {
  const calls = [];
  const fakeFetch = async (url, { headers }) => {
    calls.push({ url, headers });
    const page = Number(new URL(url).searchParams.get("p"));
    const issues = Array.from({ length: page === 1 ? 100 : 20 }, (_, i) => ({
      key: `K${page}-${i}`, rule: "go:S1", type: "CODE_SMELL", severity: "MINOR", component: "me_repo:a.go"
    }));
    return { ok: true, json: async () => ({ total: 120, issues }) };
  };
  const issues = await fetchSonarIssues(sonar, fakeFetch);
  assert.equal(issues.length, 120);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /componentKeys=me_repo&resolved=false&ps=100&p=1/);
  assert.equal(calls[0].headers.Authorization, "Bearer test-value");
  assert.equal(issues[0].file, "a.go");
});

test("a SonarQube error is reported, not swallowed", async () => {
  const fakeFetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  await assert.rejects(fetchSonarIssues(sonar, fakeFetch), /404/);
  await assert.rejects(fetchSonarIssues({ ...sonar, projectKey: "" }, fakeFetch), /TARGET_SONAR_PROJECT/);
});

test("the demo fixture loads in the same shape", () => {
  const issues = loadFixtureIssues(new URL("../fixtures/sample-issues.json", import.meta.url));
  assert.equal(issues.length, 7);
  assert.equal(issues[0].file, "src/util.js");
});
