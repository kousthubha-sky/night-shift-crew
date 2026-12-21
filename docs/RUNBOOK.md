# Runbook: Windows, Mon 21 to Wed 23 Dec

Submissions close Wed 23 Dec at 11:59 PM IST. The six-hour run goes overnight Tuesday so Wednesday is for the demo and submitting.

Commands are PowerShell. Paths assume `C:\A Drive\projects`; change them if you keep projects elsewhere.

## Monday night: set up (about 45 minutes)

1. On GitHub, make this repo public: repo Settings > General > Danger Zone > Change visibility > Public. SonarQube Cloud is free only for public repos, and the entry must be public.
2. Clone it and check it works with no keys:
   ```powershell
   cd "C:\A Drive\projects"
   git clone https://github.com/kousthubha-sky/night-shift-crew.git
   cd night-shift-crew
   node -v            # needs v22.18 or later; if older: winget install OpenJS.NodeJS.LTS
   npm install
   npm test
   npm run plug-test
   npm run demo
   ```
3. Install Tirion, then open a new terminal, run `tirion` once and pick a provider in setup (a GitHub Copilot sign-in, an API key, or Ollama all work):
   ```powershell
   $installer = (iwr -UseBasicParsing -ErrorAction Stop 'https://raw.githubusercontent.com/tirioncode/tirion/main/install.ps1').Content; & ([scriptblock]::Create([string] $installer))
   ```
4. Check Go, for the secsuite-cli tests: `go version`. If missing: `winget install GoLang.Go`, then a new terminal.
5. SonarQube Cloud: sign up with GitHub (sonarsource.com/products/sonarqube/cloud/signup-free), choose the free plan, and import two repos: `night-shift-crew` (for the passing quality gate) and `secsuite-cli` (so the crew has issues to fix). Leave automatic analysis on. On secsuite-cli's project > Information, copy the project key.
6. Get a free Gemini API key at aistudio.google.com for the triage and reviewer agents. Then:
   ```powershell
   copy .env.example .env
   notepad .env
   ```
   Paste the key after `GEMINI_API_KEY=` and check `TARGET_SONAR_PROJECT` matches the key you copied.
7. Run the checks. Every line should say ok:
   ```powershell
   npm run doctor
   ```

## Tuesday daytime: trial and Tirion on camera (about 1.5 hours)

8. A 20-minute real shift, to catch problems before the night:
   ```powershell
   $env:SHIFT_HOURS="0.35"; $env:ISSUE_PACE_MINUTES="2"; npm start
   ```
   Read the report with `npm run report`. Then close that terminal (the two settings only live in it).
9. Start a screen recording (Win+G, or OBS), run `tirion` in the repo folder and paste `prompts/tirion-html-report.md`. That's your footage of Tirion building, with its SonarQube checks. Then `git push`.
10. Check the night-shift-crew project on SonarQube Cloud shows the quality gate as Passed on main. If not, ask Tirion: "Fix the issues SonarQube Cloud reports on main for this project," and push again.

## Tuesday 9 PM: the six-hour run

11. Keep the PC awake on charger, and pause Windows Update for a week (Settings > Windows Update > Pause updates) so it can't restart overnight:
    ```powershell
    powercfg /change standby-timeout-ac 0
    powercfg /change hibernate-timeout-ac 0
    ```
12. Start the shift in a new plain terminal (not inside Tirion):
    ```powershell
    cd "C:\A Drive\projects\night-shift-crew"
    npm start
    ```
13. Pull-the-plug test on camera, in the first 15 minutes: when the log shows "is fixing", close the terminal window. Open a new one and run `npm start` again. The log says "restart #1: resumed ... from its checkpoint". Then leave it alone. The shift runs 6.5 hours from the first start, so there are still six unbroken hours after the restart.

## Wednesday: report, demo, submit

14. Put the sleep setting back: `powercfg /change standby-timeout-ac 30`
15. Read the report: `npm run report`. Copy the finished shift into the repo and push:
    ```powershell
    mkdir docs\sample-run
    copy runs\<shift-id>\run.log docs\sample-run\
    copy runs\<shift-id>\morning-report.md docs\sample-run\
    git add docs/sample-run; git commit -m "Add sample overnight run"; git push
    ```
16. Record the demo (script in `docs/DEMO.md`), 3 minutes or less. Upload to YouTube as unlisted and check it plays in a signed-out window.
17. Optional, for the keyboard prize: post on X and LinkedIn (drafts in `docs/DEMO.md`) before 11:59 PM.
18. Submit with the "SUBMIT HERE" link in WeMakeDevs' 20 Dec mail: repo link, SonarQube project link, link to `docs/sample-run/run.log`, video link, post links, and the feedback form (notes in `docs/feedback-notes.md`).
19. Optional: star github.com/future-agi/omega for the HomeView draw.

If you decide to push the crew's fixes to secsuite-cli, that's separate: `git -C work/target push origin night-shift/<shift-id>` and open a PR yourself.
