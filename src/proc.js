import { spawn } from "node:child_process";

/**
 * Run a program with an argument array (no shell unless asked) and collect its output.
 * Never rejects: the result says whether it exited, timed out or failed to start.
 */
export function runProcess(command, args, { cwd, timeoutMs = 0, shell = false, input } = {}) {
  const finalArgs = shell ? args.map(quoteForShell) : args;
  return new Promise((resolve) => {
    const started = Date.now();
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let child;
    try {
      child = spawn(command, finalArgs, { cwd, shell, windowsHide: true });
    } catch (error) {
      resolve({ code: -1, stdout, stderr: String(error), timedOut, durationMs: 0 });
      return;
    }
    const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; child.kill("SIGTERM"); }, timeoutMs) : undefined;
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", (error) => { stderr += String(error); });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr, timedOut, durationMs: Date.now() - started });
    });
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

/** With shell: true the arguments are joined into one command line, so quote any with spaces. */
export function quoteForShell(arg) {
  return /[\s"]/.test(arg) ? `"${arg.replaceAll('"', '\\"')}"` : arg;
}

export function lastLines(text, count) {
  return text.split(/\r?\n/).filter(Boolean).slice(-count).join("\n");
}
