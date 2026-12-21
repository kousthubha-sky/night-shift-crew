import { createProviderFromModel, describeModelRoute } from "@future-agi/omega-core";
import { functionModel } from "@future-agi/omega-core/testing";

export const TRIAGE_INSTRUCTIONS = [
  "You are the triage lead of a night crew that fixes SonarQube issues while the team sleeps.",
  "You get a JSON array of issues that already passed a low-risk filter.",
  "Return ONLY a JSON array, in the order to work them: [{\"key\": string, \"decision\": \"fix\" | \"skip\", \"reason\": string}].",
  "Skip anything that could change behaviour, touches a public API, needs design judgement, or spans several files.",
  "Prefer mechanical fixes: unused code, naming, duplicated literals, missing comments, simple complexity.",
  "Keep each reason under 15 words."
].join("\n");

export const REVIEWER_INSTRUCTIONS = [
  "You review one overnight fix for a SonarQube issue before it is kept.",
  "You get the issue, the diff and the test result.",
  "Return ONLY JSON: {\"verdict\": \"keep\" | \"revert\", \"reason\": string}.",
  "Revert if the diff changes behaviour, touches more than the issue needs, edits tests to make them pass,",
  "removes error handling, or if you are unsure. Keep only small, obviously safe changes.",
  "Keep the reason under 20 words."
].join("\n");

export const triageSpec = (modelId) => ({ id: "triage", name: "Triage", instructions: TRIAGE_INSTRUCTIONS, model: modelId, tools: [] });
export const reviewerSpec = (modelId) => ({ id: "reviewer", name: "Reviewer", instructions: REVIEWER_INSTRUCTIONS, model: modelId, tools: [] });

function lastUserText(request) {
  const message = request.messages.findLast((entry) => entry.role === "user");
  const content = message?.content ?? "";
  return Array.isArray(content) ? content.map((part) => part.text ?? "").join("\n") : String(content);
}

function demoTriage(request) {
  const text = lastUserText(request);
  const issues = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  const plan = issues.map((issue) => /public api/i.test(issue.message)
    ? { key: issue.key, decision: "skip", reason: "touches a public API, needs a human" }
    : { key: issue.key, decision: "fix", reason: "mechanical, single file" });
  return { content: JSON.stringify(plan) };
}

function demoReview(request) {
  const text = lastUserText(request);
  const verdict = /Tests: failed/.test(text)
    ? { verdict: "revert", reason: "tests fail after the change" }
    : { verdict: "keep", reason: "small change that matches the issue" };
  return { content: JSON.stringify(verdict) };
}

/** The model both agents use: live from NIGHT_SHIFT_MODEL, or a scripted stand-in in demo mode. */
export function createModel(config) {
  if (config.demo) {
    return functionModel({ id: "demo-crew-model", respond: (request) => {
      const text = lastUserText(request);
      return text.startsWith("TRIAGE") ? demoTriage(request) : demoReview(request);
    } });
  }
  return createProviderFromModel(config.model);
}

export function modelKeyProblem(modelSpec, env = process.env) {
  const route = describeModelRoute(modelSpec, { env });
  const missing = (route.requiredEnv ?? []).filter((alternatives) => !alternatives.some((name) => env[name]));
  return missing.length > 0 ? `set ${missing.map((alts) => alts.join(" or ")).join(", ")}` : undefined;
}

/** Pull the first JSON value out of a model reply (tolerates code fences and chatter). */
export function extractJson(text, opener) {
  const closer = opener === "[" ? "]" : "}";
  const start = String(text ?? "").indexOf(opener);
  const end = String(text ?? "").lastIndexOf(closer);
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

export function parseVerdict(text) {
  const json = extractJson(text, "{");
  if (!json || (json.verdict !== "keep" && json.verdict !== "revert")) {
    return { verdict: "revert", reason: "reviewer reply was not valid JSON", parsed: false };
  }
  return { verdict: json.verdict, reason: String(json.reason ?? "").slice(0, 200), parsed: true };
}

/** Apply the triage agent's plan; anything it left out or garbled keeps filter order. */
export function parseTriage(text, candidates) {
  const plan = extractJson(text, "[");
  const byKey = new Map(candidates.map((issue) => [issue.key, issue]));
  if (!Array.isArray(plan)) {
    return { fallback: true, items: candidates.map((issue) => ({ issue, decision: "fix", reason: "triage reply unreadable, filter order" })) };
  }
  const seen = new Set();
  const items = [];
  for (const entry of plan) {
    const issue = byKey.get(entry?.key);
    if (!issue || seen.has(issue.key)) continue;
    seen.add(issue.key);
    items.push({ issue, decision: entry.decision === "skip" ? "skip" : "fix", reason: String(entry.reason ?? "").slice(0, 160) });
  }
  return { fallback: false, items };
}
