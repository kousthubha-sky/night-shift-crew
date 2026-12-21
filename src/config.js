import { resolve } from "node:path";

const MINUTE = 60_000;

const stripTrailingSlashes = (text) => {
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end -= 1;
  return text.slice(0, end);
};

const num = (value, fallback) => {
  const parsed = Number(value);
  return value === undefined || value === "" || Number.isNaN(parsed) ? fallback : parsed;
};

function liveTimings(env) {
  return {
    shiftMs: num(env.SHIFT_HOURS, 6.5) * 60 * MINUTE,
    paceMs: num(env.ISSUE_PACE_MINUTES, 12) * MINUTE,
    patrolMs: num(env.PATROL_MINUTES, 15) * MINUTE,
    heartbeatMs: num(env.HEARTBEAT_MINUTES, 5) * MINUTE
  };
}

function demoTimings(env) {
  return {
    shiftMs: num(env.DEMO_SHIFT_SECONDS, 40) * 1000,
    paceMs: num(env.DEMO_PACE_SECONDS, 2) * 1000,
    patrolMs: num(env.DEMO_PATROL_SECONDS, 6) * 1000,
    heartbeatMs: num(env.DEMO_HEARTBEAT_SECONDS, 4) * 1000
  };
}

/** Read settings from the environment (.env is loaded by the CLI). */
export function loadConfig(env = process.env, root = process.cwd()) {
  const demo = env.DEMO_MODE === "1";
  const workDir = resolve(root, env.WORK_DIR || "work");
  return {
    demo,
    root,
    runsDir: resolve(root, env.RUNS_DIR || (demo ? "runs/demo" : "runs")),
    workDir,
    targetDir: resolve(workDir, demo ? "demo-target" : "target"),
    target: {
      repoUrl: env.TARGET_REPO_URL || "",
      defaultBranch: env.TARGET_DEFAULT_BRANCH || "",
      testCmd: demo ? "node check.js" : env.TARGET_TEST_CMD || "",
      testTimeoutMs: num(env.TARGET_TEST_TIMEOUT_SECONDS, 600) * 1000
    },
    sonar: {
      host: stripTrailingSlashes(env.SONAR_HOST || "https://sonarcloud.io"),
      projectKey: env.TARGET_SONAR_PROJECT || "",
      token: env.SONAR_TOKEN || ""
    },
    model: env.NIGHT_SHIFT_MODEL || "google:gemini-2.5-flash",
    tirion: {
      bin: env.TIRION_BIN || "tirion",
      timeoutSeconds: num(env.TIRION_TIMEOUT_SECONDS, 900)
    },
    limits: {
      maxFiles: num(env.MAX_FILES_CHANGED, 3),
      maxLines: num(env.MAX_LINES_CHANGED, 80)
    },
    stopWhenQueueEmpty: env.STOP_WHEN_QUEUE_EMPTY === "1",
    demoSlowFixMs: num(env.DEMO_SLOW_FIX_MS, 1500),
    ...(demo ? demoTimings(env) : liveTimings(env))
  };
}
