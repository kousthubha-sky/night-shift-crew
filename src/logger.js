import { join } from "node:path";
import { appendLine } from "./fsutil.js";
import { isoLocal } from "./clock.js";

const SECRET_KEYS = /api_?key|token|secret|password|authorization/i;

function redact(data) {
  if (data === undefined) return undefined;
  return JSON.parse(JSON.stringify(data, (key, value) => (SECRET_KEYS.test(key) ? "[redacted]" : value)));
}

/** One line per step in run.log (for people) and events.jsonl (for tools). */
export function createLogger(shiftDir, { quiet = false } = {}) {
  const logFile = join(shiftDir, "run.log");
  const eventsFile = join(shiftDir, "events.jsonl");
  return function log(role, event, message, data) {
    const at = isoLocal();
    const line = `${at} [${role.padEnd(8)}] ${message}`;
    appendLine(logFile, line);
    appendLine(eventsFile, JSON.stringify({ at, role, event, message, ...(data ? { data: redact(data) } : {}) }));
    if (!quiet) process.stdout.write(`${line}\n`);
  };
}
