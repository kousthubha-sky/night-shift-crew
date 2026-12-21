import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { ensureDir } from "./fsutil.js";
import { runProcess } from "./proc.js";

/** Git helpers bound to one working copy. Nothing here pushes. */
export function createGit(cwd) {
  async function git(args, { allowFail = false } = {}) {
    const result = await runProcess("git", args, { cwd });
    if (result.code !== 0 && !allowFail) {
      throw new Error(`git ${args[0]} failed: ${result.stderr.trim() || result.stdout.trim()}`);
    }
    return result.stdout.trim();
  }

  return {
    cwd,
    git,
    headSha: () => git(["rev-parse", "HEAD"]),
    currentBranch: () => git(["rev-parse", "--abbrev-ref", "HEAD"]),
    async resetTo(sha) {
      await git(["reset", "--hard", sha]);
      await git(["clean", "-fd"]);
    },
    async checkoutBranch(branch, from) {
      const exists = await git(["rev-parse", "--verify", "--quiet", branch], { allowFail: true });
      await git(exists ? ["checkout", branch] : ["checkout", "-b", branch, from]);
    },
    async diffStats(base) {
      await git(["add", "-A"]);
      const numstat = await git(["diff", "--cached", "--numstat", base]);
      const rows = numstat.split("\n").filter(Boolean).map((row) => row.split("\t"));
      const files = rows.map((row) => row[2]);
      const lines = rows.reduce((sum, row) => sum + (Number(row[0]) || 0) + (Number(row[1]) || 0), 0);
      return { files, filesChanged: files.length, linesChanged: lines };
    },
    async diffText(base, maxChars = 8000) {
      await git(["add", "-A"]);
      const diff = await git(["diff", "--cached", base]);
      return diff.length > maxChars ? `${diff.slice(0, maxChars)}\n[diff cut at ${maxChars} characters]` : diff;
    },
    async commitAll(message) {
      await git(["add", "-A"]);
      await git(["commit", "-q", "-m", message]);
      return git(["rev-parse", "--short", "HEAD"]);
    },
    async findCommitWithText(base, text) {
      const log = await git(["log", "--format=%h %s", `${base}..HEAD`], { allowFail: true });
      const line = log.split("\n").find((entry) => entry.includes(text));
      return line ? line.split(" ")[0] : undefined;
    },
    async revertCommit(sha, message) {
      await git(["revert", "--no-edit", sha]);
      await git(["commit", "--amend", "-q", "-m", message]);
    }
  };
}

async function configureIdentity(git) {
  await git.git(["config", "user.name", "Night Shift Crew"]);
  await git.git(["config", "user.email", "night-shift-crew@localhost"]);
  await git.git(["config", "commit.gpgsign", "false"]);
}

/** Clone the target once, then reuse it. Puts the crew on its own branch. */
export async function prepareTarget({ repoUrl, defaultBranch, dir, branch }) {
  if (!existsSync(dir)) {
    ensureDir(dirname(dir));
    const branchArgs = defaultBranch ? ["--branch", defaultBranch] : [];
    const clone = await runProcess("git", ["clone", ...branchArgs, repoUrl, dir]);
    if (clone.code !== 0) throw new Error(`git clone failed: ${clone.stderr.trim()}`);
  }
  const git = createGit(dir);
  await configureIdentity(git);
  const base = defaultBranch || (await git.git(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).replace(/^origin\//, "");
  await git.checkoutBranch(branch, base);
  return git;
}

export async function prepareExistingRepo({ dir, branch, defaultBranch }) {
  const git = createGit(dir);
  await configureIdentity(git);
  await git.checkoutBranch(branch, defaultBranch);
  return git;
}
