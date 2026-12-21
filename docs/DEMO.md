# Demo script (3 minutes or less) and submission text

Judges look for four things in the video: Tirion building the project, the agents working on Omega, the pull-the-plug test, and (for the AirPods prize) the morning report. Record in 1080p, terminal font large. Speak over it, or add captions.

## Shots

| Time | Show | Say |
|---|---|---|
| 0:00–0:15 | secsuite-cli open issues list in SonarQube Cloud | "Every repo has dozens of small SonarQube issues nobody fixes. Night Shift Crew fixes them while I sleep, and only keeps what it can prove." |
| 0:15–0:50 | Sped-up clips of Tirion adding the HTML morning report, with its SonarQube checks running | "Tirion is the crew's fixer, and I also use it to build on the crew. Here it adds the HTML report, and its SonarQube checks review its own code as it goes." |
| 0:50–1:00 | night-shift-crew project in SonarQube Cloud, quality gate Passed on main | "The crew's own repo passes the quality gate on main." |
| 1:00–1:40 | `npm start`, run.log scrolling: triage picks issues, Tirion fixes one, tests run, reviewer says keep, commit | "Three roles on Omega. A triage agent picks safe issues. Tirion fixes one at a time in a local clone. The test suite runs, and a reviewer agent checks the diff. A fix is kept only if tests pass, the diff is small, and the reviewer agrees." |
| 1:40–2:15 | Pull-the-plug: close the terminal mid-fix, run `npm start`, log line "resumed AZ… from checkpoint, next: fix" | "Here's the plug test. I kill it in the middle of a fix. On restart, Omega's checkpoint resumes that issue at the fix step, and nothing finished is redone." |
| 2:15–2:45 | Scroll docs/sample-run/run.log from first to last line (6+ hours), then morning-report.md | "It ran unattended for six and a half hours. In the morning I get this: what it kept, what it reverted and why, and what needs me. It says what went wrong, too." |
| 2:45–3:00 | `git log --oneline night-shift/<date>` in work/target | "Nothing was pushed. The fixes wait on a branch for me to review." |

Fill in the real numbers from your report before recording.

## Submission text (edit numbers after the run)

Night Shift Crew fixes safe SonarQube issues overnight and only keeps what it can prove. A triage agent on Omega picks low-risk issues from SonarQube Cloud. Tirion, run headless, fixes one issue at a time in a local clone of my secsuite-cli repo. The test suite runs after each fix, and a reviewer agent reads the diff. A fix is kept only when the tests pass, the diff stays small and the reviewer agrees; anything else is reverted with the reason logged. Every step is a checkpointed Omega workflow, so a killed process resumes from the last saved step. Nothing is pushed: the morning report lists what was kept, reverted and needs a human.

Last night: <N> issues attempted, <K> kept, <R> reverted, <restarts> restart(s), tests green at <time>.

Built with Tirion (the overnight fixer, and for new features with its SonarQube checks) and Omega (@future-agi/omega-core). Claude Code wrote the planning docs and the first version of the crew's code.

## Post drafts (optional, for the Keychron prize; post them yourself before 11:59 PM Wed)

X:
> Built Night Shift Crew for the #NightShift hackathon: an AI agent team that fixes safe SonarQube issues in my repo while I sleep, and keeps a fix only if tests pass and a reviewer agent agrees. Built with Tirion, run on Omega. @SonarSource @FutureAGI_ @WeMakeDevs <repo link>

LinkedIn:
> For the Night Shift hackathon by WeMakeDevs, I built Night Shift Crew: three agents that work through low-risk SonarQube issues overnight. A triage agent picks safe issues, Tirion fixes one at a time, and a reviewer agent checks every diff after the tests run. Anything doubtful is reverted, and the morning report says what was kept, what wasn't and why. It ran unattended for six hours and survives being killed mid-fix. Built with Tirion and Omega. Thanks Sonar, Future AGI and WeMakeDevs. <repo link>

Tag Sonar, Future AGI and WeMakeDevs on LinkedIn by typing @ and picking each company page.
