import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ensureDir } from "./fsutil.js";
import { runProcess } from "./proc.js";

const FILES = {
  "package.json": '{ "name": "demo-target", "private": true, "type": "module" }\n',
  "src/util.js": [
    "export function total(items) {",
    "  const unused = 42;",
    "  return items.reduce((sum, item) => sum + item, 0);",
    "}",
    "",
    "export function average(items) {",
    "  if (items.length === 0) return 0;",
    "  return total(items) / items.length;",
    "}",
    "// const legacyTotal = 0;",
    ""
  ].join("\n"),
  "src/names.js": 'export function greet(name) {\n  return "Hello, " + name;\n}\n',
  "check.js": [
    'import assert from "node:assert";',
    'import { total, average } from "./src/util.js";',
    'import { greet } from "./src/names.js";',
    "assert.equal(total([1, 2, 3]), 6);",
    "assert.equal(average([2, 4]), 3);",
    'assert.equal(greet("Ada"), "Hello, Ada");',
    'console.log("all checks passed");',
    ""
  ].join("\n")
};

/** A tiny throwaway git repo for demo mode, created once. */
export async function ensureDemoTarget(dir) {
  if (existsSync(join(dir, ".git"))) return;
  for (const [name, text] of Object.entries(FILES)) {
    ensureDir(join(dir, name, ".."));
    writeFileSync(join(dir, name), text);
  }
  const steps = [
    ["init", "-q", "-b", "main"],
    ["-c", "user.name=Night Shift Crew", "-c", "user.email=night-shift-crew@localhost", "add", "-A"],
    ["-c", "user.name=Night Shift Crew", "-c", "user.email=night-shift-crew@localhost", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "Demo target"]
  ];
  for (const args of steps) {
    const result = await runProcess("git", args, { cwd: dir });
    if (result.code !== 0) throw new Error(`demo target: git ${args.at(-1)} failed: ${result.stderr}`);
  }
}
