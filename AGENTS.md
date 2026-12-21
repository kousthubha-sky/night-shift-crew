# Instructions for coding agents in this repo

You are building Night Shift Crew, an Omega agent team that fixes safe SonarQube issues overnight on a local clone of a target repo and writes a morning report.

Read these before you plan or write code:
1. `docs/PLAN.md`: the spec, milestones and acceptance tests. Build in milestone order and commit after each one.
2. `docs/omega-notes.md`: verified Omega, Tirion and SonarQube API facts. Use them instead of guessing package names, imports or flags.

Rules:
- Node.js 22.18+, plain ESM JavaScript, `node:test` for tests. No TypeScript build step.
- Dependencies: `@future-agi/omega-core`, `@future-agi/omega-sdk`, `@future-agi/omega-memory`, `dotenv`. Ask before adding anything else.
- Keep functions small and code free of duplication, so the SonarQube quality gate passes on main. Fix every issue the SonarQube checks report on code you wrote before you commit.
- `npm test` must pass with no network and no API keys. Anything that needs a key or the network is behind an adapter with a demo-mode stand-in.
- Never write code that pushes to git remotes, opens pull requests, or calls the GitHub API.
- Never build a shell command from SonarQube or model text. Use `spawn` with an argument array.
- All state writes are write-to-temp then rename.
- Keep `README.md` accurate: only describe what exists and was run.
- Commit messages: short, imperative, one milestone or fix per commit.
