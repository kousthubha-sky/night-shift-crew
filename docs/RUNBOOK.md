# Runbook: Windows, Mon 21 to Wed 23 Dec

Submissions close Wed 23 Dec at 11:59 PM IST. The six-hour run goes overnight Tuesday so Wednesday is for the demo and submitting.

Commands are PowerShell. Paths assume `C:\A Drive\projects`; change them if you keep projects elsewhere.

## Monday night: set up (about 1 hour)

1. On GitHub, make this repo public: repo Settings > General > Danger Zone > Change visibility > Public. SonarQube Cloud is free only for public repos, and the entry must be public.
2. Clone it:
   ```powershell
   cd "C:\A Drive\projects"
   git clone https://github.com/kousthubha-sky/night-shift-crew.git
   cd night-shift-crew
   ```
3. Check Node and Go (Go is for the secsuite-cli tests):
   ```powershell
   node -v   # needs v22.18 or later
   go version
   ```
   If Node is older: `winget install OpenJS.NodeJS.LTS`. If Go is missing: `winget install GoLang.Go`. Open a new terminal after either.
4. Install Tirion, then open a new terminal:
   ```powershell
   $installer = (iwr -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/tirioncode/tirion/main/install.ps1').Content; & ([scriptblock]::Create([string] $installer))
   ```
   Run `tirion` once and pick a provider in setup (a GitHub Copilot sign-in, an API key, or Ollama all work).
5. Install the Omega CLI and connect a model:
   ```powershell
   npm i -g @future-agi/omega
   omega setup
   ```
6. Get a free Gemini API key at aistudio.google.com (for the triage and reviewer agents). Then:
   ```powershell
   copy .env.example .env
   notepad .env    # paste the key after GEMINI_API_KEY=
   ```
7. SonarQube Cloud: sign up with GitHub (sonarsource.com/products/sonarqube/cloud/signup-free), choose the free plan, and import two repos: `night-shift-crew` (for the passing quality gate) and `secsuite-cli` (so the crew has issues to fix). Leave automatic analysis on. Open secsuite-cli's project > Information and check the project key matches `TARGET_SONAR_PROJECT` in `.env`.
8. Start a screen recording (Win+G, or OBS). The demo has to show Tirion building the project, so record every Tirion session.
9. In the repo folder run `tirion`, paste `prompts/1-plan.md`, read the plan, then paste `prompts/2-build-demo.md`. Jot what worked and what broke in `docs/feedback-notes.md` as you go.

## Tuesday daytime: real adapters and a trial (2 to 3 hours)

10. In Tirion, paste `prompts/3-build-real.md`. Then run the checks:
    ```powershell
    node bin/night-shift.js doctor
    npm test
    npm run plug-test
    ```
11. Paste `prompts/4-trial-shift.md` (a 20-minute real shift). Read the report it writes.
12. Push, then check the night-shift-crew project on SonarQube Cloud shows the quality gate as Passed on main. If not, ask Tirion: "Fix the issues SonarQube Cloud reports on main for this project."

## Tuesday 9 PM: the six-hour run

13. Keep the PC awake on charger, and pause Windows Update for a week (Settings > Windows Update > Pause updates) so it can't restart overnight:
    ```powershell
    powercfg /change standby-timeout-ac 0
    powercfg /change hibernate-timeout-ac 0
    ```
14. Start the shift in a plain terminal (not inside Tirion):
    ```powershell
    cd "C:\A Drive\projects\night-shift-crew"
    npm start
    ```
15. Pull-the-plug test on camera, in the first 15 minutes: when the log shows an issue in the `fix` step, close the terminal window. Open a new one and run `npm start` again. The log should say it resumed that issue from its checkpoint. Then leave it alone. The shift runs 6.5 hours, so the log still holds six unbroken hours after the restart.

## Wednesday: report, demo, submit

16. Put the sleep settings back: `powercfg /change standby-timeout-ac 30`
17. Read the report: `npm run report`. Copy the finished shift into the repo and push:
    ```powershell
    mkdir docs\sample-run
    copy runs\<shift-id>\run.log docs\sample-run\
    copy runs\<shift-id>\morning-report.md docs\sample-run\
    git add docs/sample-run; git commit -m "Add sample overnight run"; git push
    ```
18. Record the demo (script in `docs/DEMO.md`), 3 minutes or less. Upload to YouTube as unlisted and check it plays in a signed-out window.
19. Optional, for the keyboard prize: post on X and LinkedIn (drafts in `docs/DEMO.md`) before 11:59 PM.
20. Submit with the "SUBMIT HERE" link in WeMakeDevs' 20 Dec mail: repo link, SonarQube project link, link to `docs/sample-run/run.log`, video link, post links, and the feedback form.
21. Optional: star github.com/future-agi/omega for the HomeView draw.

If you decide to push the crew's fixes to secsuite-cli, that's separate: `git -C work/target push origin night-shift/<shift-id>` and open a PR yourself.
