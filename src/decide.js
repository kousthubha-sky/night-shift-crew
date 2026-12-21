import { isTestFile } from "./issues.js";

/** The keep rule is code, not a model: tests pass AND diff in limits AND reviewer says keep. */
export function keepRule({ issue, testsPassed, stats, verdict, limits }) {
  if (stats.filesChanged === 0) return { keep: false, reason: "fixer made no change" };
  if (!testsPassed) return { keep: false, reason: "tests failed after the change" };
  if (stats.filesChanged > limits.maxFiles) return { keep: false, reason: `changed ${stats.filesChanged} files, limit ${limits.maxFiles}` };
  if (stats.linesChanged > limits.maxLines) return { keep: false, reason: `changed ${stats.linesChanged} lines, limit ${limits.maxLines}` };
  const touchedTests = stats.files.filter((file) => isTestFile(file) && file !== issue.file);
  if (touchedTests.length > 0) return { keep: false, reason: `edited a test file (${touchedTests[0]})` };
  if (verdict.verdict !== "keep") return { keep: false, reason: `reviewer: ${verdict.reason}` };
  return { keep: true, reason: verdict.reason };
}

export function commitMessage(issue) {
  return `fix(sonar): ${issue.rule} in ${issue.file} [night-shift ${issue.key}]`;
}
