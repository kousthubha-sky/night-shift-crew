import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureDemoTarget } from "../src/demo.js";
import { prepareExistingRepo } from "../src/git.js";
import { decideIssue } from "../src/tools.js";

async function context() {
  const dir = mkdtempSync(join(tmpdir(), "night-shift-decide-"));
  await ensureDemoTarget(dir);
  const git = await prepareExistingRepo({ dir, branch: "night-shift/t", defaultBranch: "main" });
  const issue = { key: "K9", rule: "javascript:S1481", file: "src/util.js" };
  const entry = { issue, status: "in_progress" };
  const ctx = {
    git,
    config: { limits: { maxFiles: 3, maxLines: 80 } },
    log: () => {},
    store: { issue: () => entry }
  };
  return { dir, git, ctx, base: await git.headSha() };
}

test("decide commits once, and a re-run after a restart finds the commit instead of committing again", async () => {
  const { dir, git, ctx, base } = await context();
  writeFileSync(join(dir, "src/util.js"), "export const total = (items) => items.length;\n");
  const args = { issueKey: "K9", baseCommit: base, review: '{"verdict":"keep","reason":"safe"}', testsPassed: "true" };
  const first = await decideIssue(ctx, args);
  const again = await decideIssue(ctx, args);
  assert.equal(first.kept, true);
  assert.equal(again.commit, first.commit);
  assert.match(again.reason, /already committed/);
  const log = await git.git(["log", "--format=%s", `${base}..HEAD`]);
  assert.equal(log.split("\n").length, 1);
  rmSync(dir, { recursive: true, force: true });
});

test("decide reverts to the base commit when the reviewer says revert", async () => {
  const { dir, git, ctx, base } = await context();
  writeFileSync(join(dir, "src/util.js"), "changed\n");
  const result = await decideIssue(ctx, { issueKey: "K9", baseCommit: base, review: '{"verdict":"revert","reason":"behaviour"}', testsPassed: "true" });
  assert.equal(result.kept, false);
  assert.equal(await git.headSha(), base);
  assert.equal(await git.git(["status", "--porcelain"]), "");
  rmSync(dir, { recursive: true, force: true });
});
