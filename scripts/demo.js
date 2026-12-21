// Runs one short demo shift: fixtures, scripted models, a fake fixer, seconds instead of minutes.
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const child = spawn(process.execPath, [join(root, "bin", "night-shift.js"), "start"], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, DEMO_MODE: "1", STOP_WHEN_QUEUE_EMPTY: process.env.STOP_WHEN_QUEUE_EMPTY ?? "1", NODE_NO_WARNINGS: "1" }
});
child.on("exit", (code) => { process.exitCode = code ?? 1; });
