import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, toolStep
} from "@future-agi/omega-core";
import { readJson, writeJsonAtomic } from "./fsutil.js";

/** Model calls can fail for a minute at 3 AM; wait and try again before giving up on an issue. */
const MODEL_RETRY = { maxAttempts: 3, backoffMs: 60000 };

export const checkpointPathOf = (shiftDir, name) => join(shiftDir, "checkpoints", `${name}.json`);

/** Triage: fetch and filter issues, let the triage agent order them, store the plan. */
export function triageWorkflow(agent) {
  return defineWorkflow({
    id: "night-shift-triage",
    name: "Night shift triage",
    steps: [
      inputStep(),
      toolStep("fetch", "fetch_candidates", { arguments: { shiftId: "{{input.shiftId}}" }, retry: { maxAttempts: 3, backoffMs: 5000 } }),
      agentStep("triage", agent, { input: "TRIAGE\nIssues to plan, as JSON:\n{{nodes.fetch.content.candidatesJson}}", retry: MODEL_RETRY }),
      toolStep("plan", "apply_triage", { arguments: { reply: "{{nodes.triage.content}}" } }),
      outputStep("final", { inputFrom: "nodes.plan.content" })
    ]
  }).workflow;
}

/** One issue: Tirion fixes it, the tests run, the reviewer reads the diff, code decides. */
export function issueWorkflow(agent) {
  const ids = { issueKey: "{{input.issueKey}}", baseCommit: "{{input.baseCommit}}" };
  return defineWorkflow({
    id: "night-shift-fix-issue",
    name: "Fix one SonarQube issue",
    steps: [
      inputStep(),
      toolStep("fix", "run_fixer", { arguments: ids, retry: { maxAttempts: 2, backoffMs: 30000 } }),
      toolStep("test", "run_tests", { arguments: ids }),
      agentStep("review", agent, { input: "{{nodes.test.content.packet}}", retry: MODEL_RETRY }),
      toolStep("decide", "decide", {
        arguments: { ...ids, review: "{{nodes.review.content}}", testsPassed: "{{nodes.test.content.passed}}" }
      }),
      outputStep("final", { inputFrom: "nodes.decide.content" })
    ]
  }).workflow;
}

function checkpointSaver(path, log) {
  let lastLogged = "";
  return (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    const { checkpoint } = event;
    writeJsonAtomic(path, { workflowRunId: event.workflowRunId, checkpoint });
    const next = checkpoint.nextNodeIds.join(", ") || "done";
    const line = `checkpoint saved: step ${checkpoint.superstep}, next: ${next}`;
    if (line === lastLogged) return;
    lastLogged = line;
    log("omega", "checkpoint", line, { next: checkpoint.nextNodeIds });
  };
}

/** Run a workflow, or resume it from its saved checkpoint after a crash. */
export async function runOrResume({ workflow, agent, tools, model, input, checkpointPath, log }) {
  const registry = new ToolRegistry();
  for (const definition of tools) registry.register(definition);
  const runtime = new OmegaRuntime({ tools: registry, providers: new ProviderRegistry().register(model) });
  const runner = new AgentWorkflowRunner({ runtime, agents: [agent], onEvent: checkpointSaver(checkpointPath, log) });
  const saved = existsSync(checkpointPath) ? readJson(checkpointPath) : undefined;
  let result;
  if (saved) {
    const next = saved.checkpoint.nextNodeIds.join(", ") || "output";
    log("omega", "resume", `resuming ${workflow.id} from its checkpoint at step ${saved.checkpoint.superstep}, next: ${next}`);
    result = await runner.resume(workflow, { input: saved.checkpoint.state.input }, { checkpoint: saved.checkpoint });
  } else {
    result = await runner.run(workflow, { input });
  }
  if (result.status !== "succeeded") throw new Error(`${workflow.id} ended ${result.status}: ${result.error?.message ?? ""}`);
  return result.output;
}
