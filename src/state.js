import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readJson, writeJsonAtomic } from "./fsutil.js";
import { isoLocal } from "./clock.js";

export const shiftDirOf = (runsDir, shiftId) => join(runsDir, shiftId);
const statePath = (shiftDir) => join(shiftDir, "state.json");

/** The newest shift whose state says it is still running, if any. */
export function findResumableShift(runsDir) {
  if (!existsSync(runsDir)) return undefined;
  const running = readdirSync(runsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readJson(statePath(join(runsDir, entry.name))))
    .filter((state) => state?.status === "running")
    .sort((a, b) => b.startedAtMs - a.startedAtMs);
  return running[0];
}

export function newShiftState({ shiftId, shiftMs, branch, targetLabel, targetPath, demo }) {
  const now = Date.now();
  return {
    shiftId,
    demo,
    status: "running",
    startedAt: isoLocal(new Date(now)),
    startedAtMs: now,
    endsAtMs: now + shiftMs,
    branch,
    target: targetLabel,
    targetPath,
    restarts: [],
    triage: { done: false },
    order: [],
    issues: {},
    patrols: [],
    testRuns: 0,
    needsYou: [],
    problems: [],
    lastHeartbeat: undefined
  };
}

/** Holds the shift state and writes it atomically after every change. */
export function createStateStore(shiftDir, initial) {
  const path = statePath(shiftDir);
  const store = {
    state: readJson(path) ?? initial,
    save() { writeJsonAtomic(path, store.state); },
    update(change) {
      change(store.state);
      store.save();
      return store.state;
    },
    issue(key) { return store.state.issues[key]; },
    setIssue(key, patch) {
      return store.update((state) => { state.issues[key] = { ...state.issues[key], ...patch }; });
    },
    nextIssue() {
      const keys = store.state.order;
      return keys.map((key) => store.state.issues[key]).find((entry) => entry.status === "in_progress")
        ?? keys.map((key) => store.state.issues[key]).find((entry) => entry.status === "queued");
    },
    counts() {
      const counts = { queued: 0, in_progress: 0, kept: 0, reverted: 0, skipped: 0, failed: 0 };
      for (const entry of Object.values(store.state.issues)) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
      return counts;
    }
  };
  store.save();
  return store;
}
