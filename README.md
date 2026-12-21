# Night Shift Crew

An AI agent team that fixes safe SonarQube issues overnight on a local clone of a repo, keeps a fix only when it can prove it, and leaves a morning report. Built for the WeMakeDevs Night Shift hackathon (17 to 23 Dec 2026) with Tirion and Omega.

> Status: being built. This README describes the design; sections marked (to do) are filled in once the code exists and has run.

## What the agents do

| Role | Runs on | Job |
|---|---|---|
| Triage | Omega agent | Picks low-risk issues from SonarQube Cloud and orders them. Can skip anything risky. |
| Fixer | Tirion, headless | Fixes one issue at a time, smallest change, in `work/target`. |
| Reviewer | Omega agent | Reads the diff and test result, says keep or revert. |

A fix is kept only when the tests pass, the diff is within limits and the reviewer agrees. Everything else is reverted and the reason is logged. Nothing is pushed: fixes wait on branch `night-shift/<date>` in the local clone.

Each issue is a checkpointed Omega workflow (fix, test, review, decide), so a killed process resumes from the last saved step without redoing finished work.

## How to run (to do)

## Demo mode and the pull-the-plug test (to do)

## Logs and the morning report (to do)

## AI tools used

- Tirion: main coding tool, wrote the code.
- Claude: wrote the planning docs (`AGENTS.md`, `docs/PLAN.md`, `docs/omega-notes.md`, `docs/RUNBOOK.md`, `docs/DEMO.md`).

## License

Apache-2.0
