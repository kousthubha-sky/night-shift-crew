import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plugTest } from "../scripts/plug-test.js";

test("pull-the-plug: a SIGKILL mid-fix resumes from the checkpoint without redoing work", { timeout: 120000 }, async () => {
  const sandbox = mkdtempSync(join(tmpdir(), "night-shift-plug-test-"));
  try {
    const result = await plugTest(sandbox);
    for (const [name, ok] of result.checks) assert.ok(ok, name);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
