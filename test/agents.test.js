import { test } from "node:test";
import assert from "node:assert/strict";
import { modelKeyProblem, parseTriage, parseVerdict } from "../src/agents.js";

test("verdicts parse from plain, fenced and chatty replies", () => {
  assert.equal(parseVerdict('{"verdict":"keep","reason":"ok"}').verdict, "keep");
  assert.equal(parseVerdict('```json\n{"verdict":"revert","reason":"too big"}\n```').verdict, "revert");
  assert.equal(parseVerdict('Sure! {"verdict":"keep","reason":"fine"} Hope that helps.').reason, "fine");
});

test("an unreadable or odd verdict means revert", () => {
  assert.deepEqual(parseVerdict("looks good to me").verdict, "revert");
  assert.equal(parseVerdict('{"verdict":"maybe"}').verdict, "revert");
  assert.equal(parseVerdict(undefined).parsed, false);
});

test("triage plan keeps known keys once, in the agent's order", () => {
  const candidates = [{ key: "A" }, { key: "B" }, { key: "C" }];
  const reply = '[{"key":"C","decision":"fix","reason":"easy"},{"key":"X","decision":"fix"},{"key":"A","decision":"skip","reason":"risky"},{"key":"C","decision":"skip"}]';
  const { fallback, items } = parseTriage(reply, candidates);
  assert.equal(fallback, false);
  assert.deepEqual(items.map((i) => [i.issue.key, i.decision]), [["C", "fix"], ["A", "skip"]]);
});

test("garbled triage falls back to filter order", () => {
  const { fallback, items } = parseTriage("I can't do that", [{ key: "A" }, { key: "B" }]);
  assert.equal(fallback, true);
  assert.deepEqual(items.map((i) => i.issue.key), ["A", "B"]);
});

test("missing model keys are named", () => {
  assert.match(modelKeyProblem("google:gemini-2.5-flash", {}), /GEMINI_API_KEY/);
  assert.equal(modelKeyProblem("google:gemini-2.5-flash", { GEMINI_API_KEY: "x" }), undefined);
  assert.equal(modelKeyProblem("ollama:qwen2.5:7b", {}), undefined);
});
