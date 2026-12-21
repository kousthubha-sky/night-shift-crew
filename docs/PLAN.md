# Night Shift Crew: build spec

This is the spec Tirion builds from. Plan first, then build in the order of the milestones at the end. Keep the README in step with what is actually built.

## The chore

Every repo collects SonarQube issues that are safe and boring to fix: unused variables, naming, missing doc comments, duplicated literals, simple complexity. Nobody does them in the day. The crew does them overnight on a local clone of one target repo, one issue at a time, and only keeps a fix when the tests still pass and a second agent agrees with it. Nothing is pushed. In the morning a human reads the report and decides what to push.

Default target: `kousthubha-sky/secsuite-cli` (Go, real test suite with `go test ./...`). Any repo that is analysed in SonarQube Cloud and has a test command works; it is set in `.env`.

## The crew

Three roles. Two are Omega agents, one is Tirion run headless.

1. **Triage (Omega agent).** Reads the open SonarQube issues for the target (after a hard filter, below) and returns an ordered work list as JSON: `[{ "key", "decision": "fix" | "skip", "reason" }]`. It may skip anything that looks risky. It has no tools that change files.
2. **Fixer (Tirion, headless).** For one issue, runs `tirion` in the target clone with a prompt file that names the file, line, rule and message, and asks for the smallest change that resolves only that issue. Runs with a timeout and `--prompt-permission-mode fail-on-ask`, so it can never sit waiting for approval at 3 AM.
3. **Reviewer (Omega agent).** Reads the issue, the diff and the test result and returns `{ "verdict": "keep" | "revert", "reason" }`. It has no tools. It is told to revert anything that changes behaviour, touches more than the issue, or edits tests to make them pass.

The decision to keep a fix is deterministic code, not a model: keep only if tests passed AND the diff is within limits AND the reviewer said keep. Anything else is reverted and recorded with the reason.

## Hard filter before triage (code, not a model)

Only these issues ever reach the triage agent:
- issue type `CODE_SMELL` (never `VULNERABILITY`, `SECURITY_HOTSPOT`; `BUG` only if severity is `MINOR` or `INFO`)
- severity `INFO`, `MINOR` or `MAJOR` (or new-style impact severity `LOW` / `MEDIUM`)
- effort 30 minutes or less, when the field is present
- file is not generated, vendored, or under `testdata/`

Log how many issues were fetched, how many passed the filter, and why the rest were dropped (counts per reason).

## One issue = one Omega workflow

Use `defineWorkflow` + `AgentWorkflowRunner` from `@future-agi/omega-core`, the pattern in cookbook `39-crash-safe-workflow` (see `docs/omega-notes.md`, which has a verified snippet). Steps:

1. `input` with `{ shiftId, issue, baseCommit }`.
2. `fix` (tool step `run_fixer`, `retry: { maxAttempts: 2 }`): first `git reset --hard <baseCommit>` and `git clean -fd`, so a re-run after a crash starts clean; then run Tirion; return `{ exitCode, outcome, filesChanged, linesChanged, diff }` (diff truncated to ~8 KB for the reviewer).
3. `test` (tool step `run_tests`): run `TARGET_TEST_CMD` in the clone with a timeout; return `{ passed, durationMs, tail }` (last 60 lines of output).
4. `review` (agent step, reviewer): input built from the issue, diff and test tail.
5. `decide` (tool step `decide`): parse the reviewer JSON (tolerate code fences; unparseable = revert), apply the keep rule, then either commit (`fix(sonar): <rule> in <file> [night-shift <issueKey>]`) or reset to `baseCommit`. Idempotent: if HEAD already has a commit whose message contains the issue key, return that result without committing again.
6. `output`.

Save the checkpoint on every `workflow.checkpointed` event to `runs/<shiftId>/checkpoints/<issueKey>.json` with write-to-temp-then-rename. On restart, an issue marked `in_progress` with a checkpoint file is resumed with `runner.resume(...)`, not started again.

Triage is its own small workflow at the start of the shift, checkpointed the same way, so a crash after triage does not re-ask the model.

## The shift loop (`npm start`)

- Shift id is the local date when the shift started, e.g. `2026-12-22`. If `runs/<today or yesterday>/state.json` exists with `status: "running"`, resume it instead of starting a new one. Count and log every restart with the resume point.
- Clone the target into `work/target` once (or `git fetch` + reuse), create branch `night-shift/<shiftId>` from the default branch. Never push. Never touch any other folder.
- Fetch issues, filter, triage, then work the list one issue at a time, at most one issue every `ISSUE_PACE_MINUTES`.
- When the list is done, patrol until the shift ends: every `PATROL_MINUTES`, re-run the full test suite on the branch (to prove the night's commits still pass together) and re-fetch issues to pick up anything new. If the suite fails, find the last kept commit that broke it by reverting kept commits newest-first until green, and record it under Needs you.
- Write a heartbeat line every `HEARTBEAT_MINUTES` so the log shows continuous unattended work.
- Stop after `SHIFT_HOURS`, write the morning report, set state `status: "done"`.
- Handle SIGINT/SIGTERM: finish writing state, log `stopping`, exit. A SIGKILL or power cut must also be safe, because every state write is atomic.

## Files the crew writes

```
runs/<shiftId>/
  run.log              human-readable, one line per step: ISO timestamp with offset, role, message
  events.jsonl         same events as JSON, for tools
  state.json           queue, per-issue status (queued | in_progress | kept | reverted | skipped | failed), restarts, counters
  checkpoints/<key>.json
  prompts/<key>.md     the exact prompt given to Tirion
  morning-report.md    rewritten after every issue, final at shift end
work/target/           the clone the crew works in
```

`runs/` and `work/` are git-ignored, except one finished shift that is copied to `docs/sample-run/` for the submission.

## Morning report (bonus prize, keep it short and honest)

`runs/<shiftId>/morning-report.md`, also printed by `npm run report`:

```
# Night Shift report, <date>
<one-line headline, e.g. "7 fixes kept, 3 reverted, 1 thing needs you. Tests green at 6:02 AM.">

## Kept (on branch night-shift/<date>, not pushed)
- <rule> in <file>:<line>, commit <short sha>. <reviewer reason>

## Reverted
- <rule> in <file>: <reason: tests failed | diff too big | reviewer said revert | Tirion timed out>

## Needs you
- <anything a human must decide, including issues triage skipped as risky>

## What went wrong
- <restarts with the step they resumed from, provider errors, retries>. Say "Nothing" only if nothing did.

## Numbers
Shift <start>–<end>, <n> issues fetched, <n> passed the filter, <n> attempted, test runs <n>, restarts <n>.

## To ship it
git -C work/target log --oneline night-shift/<date>
git -C work/target push origin night-shift/<date>   (your call)
```

## Safety rules (put these in code, and test them)

- Never push, never open PRs, never call the GitHub API.
- Never run a shell command built from SonarQube text. Issue text only goes into the prompt file.
- The fixer runs only inside `work/target`.
- Limits from `.env`: `MAX_FILES_CHANGED` (default 3), `MAX_LINES_CHANGED` (default 80). Over the limit = revert.
- A fix that edits a test file is reverted unless the issue itself is in that test file.
- Secrets only from `.env`; never written to logs.

## Demo mode (so judges can run it without keys)

`DEMO_MODE=1 npm start` uses `fixtures/sample-issues.json`, a tiny throwaway git repo created under `work/demo-target`, a scripted model (`scriptedModel` from `@future-agi/omega-core/testing`) for triage and review, and a fake fixer that makes a small deterministic edit. Pace is seconds, not minutes. Everything else (checkpoints, resume, logs, report) is the real code path.

`npm run plug-test`: starts demo mode in a child process, kills it with SIGKILL while an issue is in the `fix` step, restarts it, and checks that finished issues were not redone, the killed issue resumed from its checkpoint, and exactly one commit exists per kept issue. Print a short pass/fail summary. This is what the judges will try by hand.

## Tests (`npm test`, node:test, no network, no keys)

- hard filter
- reviewer JSON parsing (fenced, plain, garbage)
- keep rule
- decide step idempotency
- state file atomic write and resume selection
- report rendering from a fixture state
- the plug test in demo mode

## Code quality (SonarQube must pass on main)

Plain ESM JavaScript on Node 22.18+, small modules, no function over ~40 lines, no duplicated blocks, no unused code, no `console.log` outside the logger and CLI, handle every rejected promise. Run Tirion with the SonarQube checks on and fix what they find before each commit.

## Milestones (commit after each)

1. Project skeleton: package.json, the three `@future-agi` packages installed, config loader for `.env`, logger, state store, README stub. `npm test` runs.
2. Demo-mode crew end to end with scripted models and fake fixer: triage workflow, per-issue workflow with checkpoints, shift loop, heartbeat, report.
3. `npm run plug-test` passing.
4. Real adapters: SonarQube Cloud fetch, Tirion fixer, test runner, git helpers, live model from `NIGHT_SHIFT_MODEL`.
5. One real 20-minute shift against the target (`SHIFT_HOURS=0.35`), read the report, fix what was wrong.
6. README final: what the agents do, how to run, demo mode, plug test, sample run, AI tools used.
