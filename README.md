# Night Shift Crew

An AI agent team that fixes safe SonarQube issues overnight on a local clone of a repo, keeps a fix only when it can prove it, and leaves a short morning report. Built for the WeMakeDevs Night Shift hackathon (17 to 23 Dec 2026) with Tirion and Omega.

## What the agents do

| Role | Runs on | Job |
|---|---|---|
| Triage | Omega agent | Orders the low-risk SonarQube issues and skips anything that could change behaviour or touch a public API. |
| Fixer | Tirion, headless | Fixes one issue at a time with the smallest change, inside `work/target`. |
| Reviewer | Omega agent | Reads the issue, the diff and the test result, and says keep or revert. |

Before triage, plain code drops anything risky: vulnerabilities, security hotspots, bugs above minor, high severity, effort over 30 minutes, generated or vendored files.

The keep rule is code, not a model. A fix is committed only when:
- the target's tests pass,
- it changes at most 3 files and 80 lines (configurable),
- it doesn't edit a test file other than the one the issue is in,
- and the reviewer says keep.

Anything else is reset to the issue's starting commit and the reason goes in the report. Nothing is pushed: kept fixes wait on branch `night-shift/<date>` in the local clone for a human to review.

When the queue is empty, the crew patrols until the shift ends: every 15 minutes it runs the full test suite on the branch, and if the night's fixes broke the suite together, it reverts them newest-first until it's green and flags it.

## Survives being killed

Each issue is an Omega workflow (`fix`, `test`, `review`, `decide`) run by `AgentWorkflowRunner`, and every checkpoint is written to disk (temp file, then rename) before the next step starts. Triage is a checkpointed workflow too. On restart, `npm start` finds the running shift, logs where it resumes, and calls `runner.resume(...)` on the issue that was in flight. Finished steps are not run again. The fix step resets the clone to the issue's starting commit before it runs, and the decide step checks for an existing commit with the issue key, so the steps that do run again don't double up.

`npm run plug-test` shows this: it starts a demo shift, kills it with SIGKILL in the middle of a fix, restarts it and checks the result.

```
restart #1: resumed DEMO-2 from its checkpoint, next step: fix
PASS  first run was killed mid-fix
PASS  second run finished the shift
PASS  one restart recorded, resumed at the killed issue
PASS  DEMO-1 (finished before the kill) was not fixed again
PASS  DEMO-2 (killed mid-fix) ran the fixer twice, nothing else did
PASS  exactly one commit per kept fix
```

## Try it without any keys

Needs Node.js 22.18+ and git.

```
npm install
npm test            # 24 tests, no network
npm run plug-test   # the pull-the-plug test
npm run demo        # a 1-minute demo shift
npm run report      # the morning report of the newest shift
```

Demo mode uses `fixtures/sample-issues.json`, a throwaway git repo in `work/demo-target`, Omega's scripted model for the two agents, and a fake fixer. Everything else is the real code path.

## Run a real shift

1. Import the target repo into SonarQube Cloud (free for public repos).
2. Install Tirion and set up its model (`tirion`, then `/setup`).
3. Copy `.env.example` to `.env` and fill in the target repo, its test command, its SonarQube project key, the model for the agents and its key.
4. `npm run doctor` checks Node, git, the test command, Tirion, the model key and the SonarQube project, one line each.
5. `npm start`. The shift runs `SHIFT_HOURS` (default 6.5). Stop it any time with Ctrl+C or by closing the window; `npm start` resumes it.

The agents' model is any `vendor:model` that Omega's `createProviderFromModel` supports, for example `google:gemini-2.5-flash`, `groq:llama-3.3-70b-versatile` or `ollama:qwen2.5:7b`.

## What the crew writes

```
runs/<shift-id>/
  run.log             one line per step: ISO time with offset, role, message
  events.jsonl        the same events as JSON
  state.json          queue, each issue's status, restarts, patrols
  checkpoints/        Omega workflow checkpoints, one file per issue
  prompts/            the exact prompt Tirion got for each issue
  morning-report.md   rewritten after every issue, final at shift end
work/target/          the clone the crew works in (never pushed)
```

## Code map

| File | What it does |
|---|---|
| `src/crew.js` | Opens or resumes a shift, runs triage, works the queue, patrols, heartbeat, report |
| `src/workflows.js` | The two Omega workflows and checkpoint save and resume |
| `src/tools.js` | Omega tools: fetch and filter, apply triage, run Tirion, run tests, decide |
| `src/agents.js` | Triage and reviewer agents, model setup, reply parsing |
| `src/decide.js` | The keep rule |
| `src/issues.js`, `src/sonar.js` | SonarQube Cloud issues and the hard filter |
| `src/fixers.js` | Headless Tirion fixer, demo fixer, test runner |
| `src/git.js` | Clone, branch, reset, diff stats, commit (no push) |
| `src/report.js` | The morning report |

## AI tools used

- Claude Code (Anthropic) wrote the planning docs and the first version of the crew's code.
- Tirion does every overnight fix, run headless with `--prompt-permission-mode fail-on-ask`.

## License

Apache-2.0. The checkpoint pattern follows Omega's cookbook recipe `39-crash-safe-workflow` (Apache-2.0).
