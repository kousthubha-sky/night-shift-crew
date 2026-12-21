import { readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { sleep } from "./clock.js";
import { writeFileAtomic } from "./fsutil.js";
import { runProcess } from "./proc.js";

export const RETRYABLE_EXIT = 75;

/** The prompt Tirion gets. Issue text only ever goes into this file, never into a shell. */
export function buildFixPrompt(issue) {
  return [
    `Fix exactly one SonarQube issue in this repository, with the smallest change that resolves it.`,
    ``,
    `- File: ${issue.file}`,
    `- Line: ${issue.line ?? "not given"}`,
    `- Rule: ${issue.rule}`,
    `- Message: ${issue.message}`,
    ``,
    `Rules:`,
    `- Change only what this issue needs. Do not refactor, reformat or rename anything else.`,
    `- Do not change behaviour. Do not edit tests to make them pass.`,
    `- Do not add dependencies, and do not run git commands; the caller commits or reverts.`,
    `- If the issue is a false positive or can't be fixed safely, change nothing and say why.`
  ].join("\n");
}

function parseResultJson(stdout) {
  const start = stdout.lastIndexOf("{\"");
  if (start < 0) return {};
  try {
    return JSON.parse(stdout.slice(start));
  } catch {
    return {};
  }
}

/** Tirion run headless in the target clone. */
export function createTirionFixer({ bin, timeoutSeconds }) {
  return {
    name: "tirion",
    async fix({ issue, cwd, promptPath }) {
      writeFileAtomic(promptPath, buildFixPrompt(issue));
      // A path relative to the clone keeps spaces in the project folder out of the command line.
      const args = [
        "--prompt", `@${relative(cwd, promptPath)}`, "--timeout", String(timeoutSeconds),
        "--prompt-permission-mode", "fail-on-ask", "--format", "result-json"
      ];
      const result = await runProcess(bin, args, {
        cwd, timeoutMs: (timeoutSeconds + 60) * 1000, shell: process.platform === "win32"
      });
      const json = parseResultJson(result.stdout);
      return {
        exitCode: result.code,
        outcome: json.outcome ?? (result.timedOut ? "timed out" : "unknown"),
        summary: String(json.final_text ?? result.stderr.slice(-400)).slice(0, 600),
        durationMs: result.durationMs
      };
    }
  };
}

/** Demo stand-in: a small deterministic edit described in the fixture issue. */
export function createDemoFixer({ slowMs = 0 } = {}) {
  return {
    name: "demo-fixer",
    async fix({ issue, cwd, promptPath }) {
      writeFileAtomic(promptPath, buildFixPrompt(issue));
      await sleep(slowMs);
      const edit = issue.demo ?? {};
      const path = join(cwd, edit.file ?? issue.file);
      let text = readFileSync(path, "utf8");
      if (edit.find !== undefined) text = text.replace(edit.find, edit.replace ?? "");
      if (edit.appendLines) text += Array.from({ length: edit.appendLines }, (_, i) => `// filler ${i}`).join("\n") + "\n";
      writeFileSync(path, text);
      return { exitCode: 0, outcome: "completed", summary: `demo edit on ${edit.file ?? issue.file}`, durationMs: slowMs };
    }
  };
}

/** Run the target's test command. The command comes from .env, never from issue text. */
export async function runTestCommand({ testCmd, cwd, timeoutMs }) {
  if (!testCmd) return { passed: true, skipped: true, durationMs: 0, tail: "no test command set" };
  const result = await runProcess(testCmd, [], { cwd, timeoutMs, shell: true });
  const output = `${result.stdout}\n${result.stderr}`;
  return {
    passed: result.code === 0 && !result.timedOut,
    skipped: false,
    timedOut: result.timedOut,
    durationMs: result.durationMs,
    tail: output.split(/\r?\n/).filter(Boolean).slice(-60).join("\n")
  };
}
