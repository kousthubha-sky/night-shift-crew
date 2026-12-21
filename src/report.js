import { isoLocal, shortTime, formatDuration } from "./clock.js";

const byStatus = (state, status) => state.order.map((key) => state.issues[key]).filter((entry) => entry.status === status);
const where = ({ issue }) => {
  const line = issue.line ? ":" + issue.line : "";
  return `${issue.rule} in ${issue.file}${line}`;
};

function needsPhrase(count) {
  if (count === 0) return "nothing needs you";
  return count === 1 ? "1 thing needs you" : `${count} things need you`;
}

function testsPhrase(lastPatrol) {
  if (!lastPatrol) return "";
  const colour = lastPatrol.passed ? "green" : "RED";
  return ` Tests ${colour} at ${shortTime(lastPatrol.at)}.`;
}

function headline(state, counts) {
  const fixes = counts.kept === 1 ? "1 fix kept" : `${counts.kept} fixes kept`;
  const needs = state.needsYou.length + counts.skipped + counts.failed;
  return `${fixes}, ${counts.reverted} reverted, ${needsPhrase(needs)}.${testsPhrase(state.patrols.at(-1))}`;
}

function listOr(lines, empty) {
  return lines.length > 0 ? lines.join("\n") : empty;
}

function wentWrong(state) {
  const lines = state.restarts.map((restart) => `- Restarted at ${shortTime(restart.at)}; ${restart.resumedFrom}.`);
  for (const problem of state.problems) lines.push(`- ${problem}`);
  for (const entry of Object.values(state.issues)) {
    if ((entry.attempts ?? 0) > 1) lines.push(`- ${entry.issue.key} needed ${entry.attempts} fixer runs (a retry or a restart mid-fix).`);
  }
  if (state.triage.fallback) lines.push("- The triage reply was unreadable, so issues were worked in filter order.");
  return listOr(lines, "- Nothing.");
}

function counts(state) {
  const result = { queued: 0, in_progress: 0, kept: 0, reverted: 0, skipped: 0, failed: 0 };
  for (const entry of Object.values(state.issues)) result[entry.status] += 1;
  return result;
}

/** The morning handover. Short, and honest about what went wrong. */
export function renderReport(state) {
  const tally = counts(state);
  const ended = state.status === "running" ? `${isoLocal().slice(11, 16)} (still running)` : shortTime(state.endedAt);
  const kept = byStatus(state, "kept").map((e) => `- ${where(e)}, commit ${e.commit}. ${e.reason}`);
  const reverted = byStatus(state, "reverted").map((e) => `- ${where(e)}: ${e.reason}`);
  const needs = [
    ...state.needsYou.map((line) => `- ${line}`),
    ...byStatus(state, "skipped").map((e) => `- Triage skipped ${where(e)}: ${e.triageReason}`),
    ...byStatus(state, "failed").map((e) => `- ${where(e)} failed: ${e.reason}`)
  ];
  const attempted = tally.kept + tally.reverted + tally.failed;
  return [
    `# Night Shift report, ${state.shiftId}`,
    "",
    headline(state, tally),
    "",
    `## Kept (on branch ${state.branch}, not pushed)`,
    listOr(kept, "- None."),
    "",
    "## Reverted",
    listOr(reverted, "- None."),
    "",
    "## Needs you",
    listOr(needs, "- Nothing."),
    "",
    "## What went wrong",
    wentWrong(state),
    "",
    "## Numbers",
    `Shift ${shortTime(state.startedAt)} to ${ended} (${formatDuration((state.endedAtMs ?? Date.now()) - state.startedAtMs)}), target ${state.target}. ` +
      `${state.triage.fetched ?? 0} issues fetched, ${state.triage.candidates?.length ?? 0} passed the filter, ${attempted} attempted, ` +
      `${tally.queued + tally.in_progress} left in the queue, ${state.testRuns} test runs, ${state.patrols.length} patrols, ${state.restarts.length} restart(s).`,
    "",
    "## To ship it",
    "```",
    `git -C ${state.targetPath ?? "work/target"} log --oneline ${state.branch}`,
    `git -C ${state.targetPath ?? "work/target"} push origin ${state.branch}   # your call`,
    "```",
    ""
  ].join("\n");
}
