#!/usr/bin/env node
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { loadConfig } from "../src/config.js";
import { runShift } from "../src/crew.js";
import { printReport, printStatus, runDoctor } from "../src/commands.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: join(root, ".env"), quiet: true });
const config = loadConfig(process.env, root);
const command = process.argv[2] ?? "start";
// run.log is the record; if the terminal goes away, keep working instead of crashing on stdout.
process.stdout.on("error", () => undefined);

async function start() {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  await runShift(config, { signal: controller.signal });
}

const commands = {
  start,
  report: () => printReport(config),
  status: () => printStatus(config),
  doctor: () => runDoctor(config)
};

if (!commands[command]) {
  process.stderr.write(`Unknown command "${command}". Use: start, report, status, doctor\n`);
  process.exit(2);
}

try {
  const code = await commands[command]();
  process.exitCode = typeof code === "number" ? code : 0;
} catch (error) {
  process.stderr.write(`night-shift: ${error.message}\n`);
  process.exitCode = 1;
}
