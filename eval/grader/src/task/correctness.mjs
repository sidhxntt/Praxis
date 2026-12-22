// Correctness: the task's hidden tests, run against the application over HTTP.
// The grader never reads the repository for this: it runs the test files it is
// given with `node --test` and reads their TAP output.

import { run } from "../lib/exec.mjs";

/**
 * Parses the top-level results of node --test --test-reporter=tap.
 * Indented lines belong to subtests and are ignored.
 */
export function parseTap(text) {
  const tests = [];
  let failures = 0;
  for (const line of text.split("\n")) {
    const match = /^(not ok|ok) (\d+) - (.*)$/.exec(line);
    if (!match) continue;
    const ok = match[1] === "ok";
    const name = match[3].replace(/\s+# (SKIP|TODO).*$/i, "").trim();
    const skipped = / # (SKIP|TODO)/i.test(match[3]);
    tests.push({ name, ok, skipped });
    if (!ok) failures += 1;
  }
  return { tests, failures };
}

/**
 * @param {{ files: string[], baseUrl: string, cwd: string, env?: Record<string,string>, timeoutSeconds?: number }} options
 */
export async function runHiddenTests(options) {
  const { files, baseUrl, cwd } = options;
  if (files.length === 0) return { ok: false, reason: "the task has no hidden tests", tests: [], passed: 0, failed: 0 };
  const result = await run(process.execPath, ["--test", "--test-reporter=tap", "--test-concurrency=1", ...files], {
    cwd,
    env: { ...options.env, EVAL_BASE_URL: baseUrl, NO_COLOR: "1" },
    timeoutMs: (options.timeoutSeconds ?? 600) * 1000,
  });
  const parsed = parseTap(result.stdout);
  const passed = parsed.tests.filter((test) => test.ok && !test.skipped).length;
  const failed = parsed.tests.filter((test) => !test.ok).length;
  return {
    ok: result.code === 0 && failed === 0 && passed > 0,
    exitCode: result.code,
    timedOut: result.timedOut,
    tests: parsed.tests,
    passed,
    failed,
    output: `${result.stdout}\n${result.stderr}`.trim().slice(-8000),
  };
}
