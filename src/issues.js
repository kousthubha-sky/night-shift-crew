const SAFE_SEVERITIES = new Set(["INFO", "MINOR", "MAJOR", "LOW", "MEDIUM"]);
const SKIP_PATH = /(^|\/)(testdata|vendor|node_modules|dist|build|generated)\//i;
const GENERATED_FILE = /(\.pb\.go|\.gen\.|_generated\.|\.min\.js)$/i;
const MAX_EFFORT_MIN = 30;

const EFFORT_UNITS = { d: 480, h: 60, min: 1 };

/** "1h30min" -> 90, "5min" -> 5, missing -> undefined */
export function effortMinutes(effort) {
  if (!effort) return undefined;
  let total = 0;
  let digits = "";
  let unit = "";
  const flush = () => {
    if (digits && EFFORT_UNITS[unit]) total += Number(digits) * EFFORT_UNITS[unit];
    digits = "";
    unit = "";
  };
  for (const char of String(effort).replaceAll(" ", "")) {
    const isDigit = char >= "0" && char <= "9";
    if (isDigit && unit) flush();
    if (isDigit) digits += char;
    else unit += char;
  }
  flush();
  return total;
}

function worstImpactSeverity(impacts) {
  if (!Array.isArray(impacts) || impacts.length === 0) return undefined;
  const order = ["INFO", "LOW", "MEDIUM", "HIGH", "BLOCKER"];
  return impacts.map((impact) => impact.severity).sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
}

/** Turn a SonarQube issue into the small shape the crew uses. */
export function normalizeIssue(raw) {
  const component = String(raw.component ?? "");
  const file = component.includes(":") ? component.slice(component.indexOf(":") + 1) : component;
  return {
    key: raw.key,
    rule: raw.rule,
    type: raw.type,
    severity: raw.severity ?? worstImpactSeverity(raw.impacts),
    impactSeverity: worstImpactSeverity(raw.impacts),
    file,
    line: raw.line ?? raw.textRange?.startLine,
    message: raw.message,
    effortMin: effortMinutes(raw.effort ?? raw.debt),
    ...(raw.demo ? { demo: raw.demo } : {})
  };
}

function dropReason(issue) {
  if (issue.type === "VULNERABILITY" || issue.type === "SECURITY_HOTSPOT") return "security issue, needs a human";
  if (issue.type === "BUG" && !["INFO", "MINOR", "LOW"].includes(issue.severity)) return "bug above minor";
  if (issue.type !== "CODE_SMELL" && issue.type !== "BUG") return "not a code smell";
  const severity = issue.impactSeverity ?? issue.severity;
  if (!SAFE_SEVERITIES.has(severity) || !SAFE_SEVERITIES.has(issue.severity)) return "severity too high";
  if (issue.effortMin !== undefined && issue.effortMin > MAX_EFFORT_MIN) return "effort over 30 min";
  if (!issue.file || SKIP_PATH.test(issue.file) || GENERATED_FILE.test(issue.file)) return "generated, vendored or test data";
  return undefined;
}

/** Hard filter in code: only low-risk issues ever reach the triage agent. */
export function hardFilter(issues) {
  const kept = [];
  const dropped = {};
  for (const issue of issues) {
    const reason = dropReason(issue);
    if (reason) dropped[reason] = (dropped[reason] ?? 0) + 1;
    else kept.push(issue);
  }
  return { kept, dropped };
}

const TEST_FILE_PATTERNS = [/_test\.go$/, /\.(test|spec)\.[jt]sx?$/, /(^|\/)test_[^/]+\.py$/, /(^|\/)tests?\//];

export function isTestFile(path) {
  return TEST_FILE_PATTERNS.some((pattern) => pattern.test(path));
}
