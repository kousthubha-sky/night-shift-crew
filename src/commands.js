import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readJson } from "./fsutil.js";
import { runProcess } from "./proc.js";
import { modelKeyProblem } from "./agents.js";
import { fetchSonarIssues } from "./sonar.js";
import { renderReport } from "./report.js";

function latestShiftDir(runsDir) {
  if (!existsSync(runsDir)) return undefined;
  const dirs = readdirSync(runsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(runsDir, entry.name, "state.json")))
    .map((entry) => join(runsDir, entry.name))
    .sort((a, b) => readJson(join(b, "state.json")).startedAtMs - readJson(join(a, "state.json")).startedAtMs);
  return dirs[0];
}

/** The newest real shift, or the newest demo shift if no real one has run. */
const newestShift = (runsDir) => latestShiftDir(runsDir) ?? latestShiftDir(join(runsDir, "demo"));

export function printReport(config) {
  const dir = newestShift(config.runsDir);
  if (!dir) throw new Error("no shift has run yet");
  process.stdout.write(renderReport(readJson(join(dir, "state.json"))));
}

export function printStatus(config) {
  const dir = newestShift(config.runsDir);
  if (!dir) throw new Error("no shift has run yet");
  const state = readJson(join(dir, "state.json"));
  const tail = readFileSync(join(dir, "run.log"), "utf8").trim().split("\n").slice(-10).join("\n");
  process.stdout.write(`shift ${state.shiftId}: ${state.status}, last heartbeat ${state.lastHeartbeat ?? "none"}\n${tail}\n`);
}

async function check(name, test) {
  try {
    const detail = await test();
    const suffix = detail ? ": " + detail : "";
    process.stdout.write(`ok    ${name}${suffix}\n`);
    return true;
  } catch (error) {
    process.stdout.write(`FAIL  ${name}: ${error.message}\n`);
    return false;
  }
}

async function commandWorks(command, args, shell = false) {
  const result = await runProcess(command, args, { timeoutMs: 30000, shell });
  if (result.code !== 0) throw new Error((result.stderr || result.stdout).trim().split("\n")[0] || `exit ${result.code}`);
  return result.stdout.trim().split("\n")[0];
}

function requireValue(value, hint) {
  if (!value) throw new Error(hint);
  return value;
}

function nodeVersionOk() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 18)) throw new Error(`found ${process.versions.node}`);
  return process.versions.node;
}

function modelKeyOk(model) {
  const problem = modelKeyProblem(model);
  if (problem) throw new Error(problem);
  return "found";
}

async function sonarOk(sonar) {
  const issues = await fetchSonarIssues(sonar);
  return `${issues.length} open issues in ${sonar.projectKey}`;
}

/** One line per check, so setup problems show up before the night, not during it. */
export async function runDoctor(config) {
  const checks = [
    ["node 22.18+", nodeVersionOk],
    ["git", () => commandWorks("git", ["--version"])]
  ];
  if (!config.demo) {
    checks.push(
      ["target repo set", () => requireValue(config.target.repoUrl, "set TARGET_REPO_URL")],
      ["test command set", () => requireValue(config.target.testCmd, "set TARGET_TEST_CMD")],
      ["tirion on PATH", () => commandWorks(config.tirion.bin, ["--version"], process.platform === "win32")],
      [`model key for ${config.model}`, () => modelKeyOk(config.model)],
      ["SonarQube Cloud issues", () => sonarOk(config.sonar)]
    );
  }
  const results = [];
  for (const [name, test] of checks) results.push(await check(name, test));
  return results.every(Boolean) ? 0 : 1;
}
