# Omega and Tirion facts for this build

Checked on 21 Dec 2026 against `@future-agi/omega-core@1.9.0` from npm (Node 22.24) and the Tirion docs. Use these instead of guessing.

## Packages

```
npm i @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory
```

`@future-agi/omega-core` needs Node 22.18 or later. The cookbook in the Omega repo imports `@omega/core`; with the npm package, import from `@future-agi/omega-core` and `@future-agi/omega-core/testing` instead. The API is the same.

## Checkpointed workflow, resume after a kill (verified)

This is a cut-down version of cookbook `39-crash-safe-workflow` (Apache-2.0, future-agi/omega). It ran here: killed with SIGKILL inside the `fix` step, then resumed. On resume, `prepare` did not run again, `fix` ran again (it was in flight), and the reviewer's text reached the next tool step through the template.

```js
import { writeFileSync, readFileSync, renameSync } from "node:fs";
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, tool, toolStep
} from "@future-agi/omega-core";
import { scriptedModel } from "@future-agi/omega-core/testing";

const model = scriptedModel({ id: "scripted-reviewer", turns: [() => ({ content: '{"verdict":"keep","reason":"small rename"}' })] });
const reviewer = { id: "reviewer", name: "Reviewer", instructions: "Reply with JSON only.", model: model.id, tools: [] };

const runFixer = tool({
  name: "run_fixer", description: "Fix one issue", inputSchema: { issueKey: "string" },
  execute: async ({ issueKey }) => ({ changed: 1 })
});
const decide = tool({
  name: "decide", description: "Keep or revert", inputSchema: { review: "string" },
  execute: ({ review }) => ({ kept: true })
});

const workflow = defineWorkflow({
  id: "fix-issue", name: "Fix issue",
  steps: [
    inputStep(),
    toolStep("fix", "run_fixer", { arguments: { issueKey: "{{input.issueKey}}" }, retry: { maxAttempts: 2, backoffMs: 10 } }),
    agentStep("review", reviewer, { input: "Review {{input.issueKey}}, changed {{nodes.fix.content.changed}}" }),
    toolStep("decide", "decide", { arguments: { review: "{{nodes.review.content}}" } }),
    outputStep("final", { inputFrom: "nodes.decide.content" })
  ]
}).workflow;

const tools = new ToolRegistry();
tools.register(runFixer);
tools.register(decide);
const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });

const CK = "runs/demo/checkpoints/AZ-1.json";
const onEvent = (event) => {
  if (event.kind !== "workflow.checkpointed") return;
  writeFileSync(`${CK}.tmp`, JSON.stringify({ checkpoint: event.checkpoint }));
  renameSync(`${CK}.tmp`, CK); // a kill mid-write leaves the previous checkpoint intact
};
const runner = new AgentWorkflowRunner({ runtime, agents: [reviewer], onEvent });

// first run
await runner.run(workflow, { input: { issueKey: "AZ-1" } });

// after a crash
const { checkpoint } = JSON.parse(readFileSync(CK, "utf8"));
await runner.resume(workflow, { input: checkpoint.state.input }, { checkpoint });
```

Checkpoint fields seen: `checkpoint.superstep`, `checkpoint.completedNodeIds`, `checkpoint.nextNodeIds`, `checkpoint.state.input`. Log the resume point from these. The run result has `status`, `output` and `steps[]` (each with `nodeId`, `superstep`, `attempts`).

Expect this warning on stderr: `[OMEGA_WORKFLOW_TOOL_JOURNAL_ABSENT] tool calls re-run on resume`. It is why the fixer resets the clone to `baseCommit` before it starts.

## Live models (verified with `describeModelRoute`)

`createProviderFromModel(spec)` from `@future-agi/omega-core` builds a provider from a `vendor:model` string. Register it with `new ProviderRegistry().register(provider)` and use `provider.id` as the agent's `model`.

| `NIGHT_SHIFT_MODEL` | Key variable | Note |
|---|---|---|
| `google:gemini-2.5-flash` | `GEMINI_API_KEY` | free tier is enough for ~50 calls a night |
| `groq:llama-3.3-70b-versatile` | `GROQ_API_KEY` | free tier |
| `ollama:qwen2.5:7b` | none | local, `OLLAMA_HOST` optional |
| `openrouter:<model>` | `OPENROUTER_API_KEY` | |

`openai-compatible:` is not a vendor in `createProviderFromModel` (it only exists in the cookbook's test helper).

## Tirion headless (from tirioncode.com/docs/automation)

```
tirion --prompt @runs/<shift>/prompts/<key>.md --cd work/target --timeout 900 --prompt-permission-mode fail-on-ask --format result-json
```

- Pass the prompt as a file with `--prompt @path`. No shell quoting problems on Windows.
- `--format result-json` prints one JSON object at the end with `final_text`, `outcome`, `session_id`, `usage`. Agent activity goes to stderr.
- Exit codes: `0` done, `1` stopped short or failed, `2` bad command, `75` provider connection lost (safe to rerun), `143` timeout or signal.
- There is no model flag; the model comes from Tirion's own settings (`/setup` or `$TIRION_HOME/config/user-settings.toml`).
- Spawn it with `child_process.spawn` and an argument array. On Windows set `shell: true` only if `tirion` is a `.cmd` shim; the prompt is a file path, so nothing user-controlled reaches the shell.

## SonarQube Cloud issues API

`GET https://sonarcloud.io/api/issues/search?componentKeys=<projectKey>&resolved=false&ps=100&p=<page>`

Public projects need no token; send `Authorization: Bearer <SONAR_TOKEN>` if one is set. Page until `p * ps >= total`. Fields used: `key`, `rule`, `severity`, `type`, `component` (`<projectKey>:<path>`), `line`, `message`, `effort`, `impacts`. Check these names against one live response before relying on them, and keep a saved copy as the demo fixture.
