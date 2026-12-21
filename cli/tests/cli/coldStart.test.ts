import { spawnSync } from "node:child_process";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * Cold-start budget (spec 11.2): the commands agents and shells call most
 * must start fast. Each run is a new Node process on the built CLI, timed
 * from spawn to exit, so the budget includes Node's own start-up.
 *
 * Measured on 21 December 2026 (Apple Silicon laptop, Node 26.4, built CLI,
 * 21 runs each, nothing else running): bare `node -e ""` 21 ms median;
 * `praxiflow --version` 41 ms median (38 to 47 ms); `praxiflow options
 * --json` 39 ms median (37 to 46 ms). The spec's starting budget, 300 ms,
 * is more than twice the measured median, so it stands; tighten it once CI
 * hardware has been measured. The MCP SDK loads only for `praxiflow mcp`,
 * and verify's steps only for `praxiflow verify`.
 */
export const COLD_START_BUDGET_MS = 300;

const RUNS = 9;

let cli: BuiltCli;

beforeAll(() => {
  cli = buildCli();
}, 180_000);

function medianStartup(args: string[]): { median: number; samples: number[] } {
  // One untimed run warms the file system cache, as on any machine that has run praxiflow before.
  spawnSync(process.execPath, [cli.entry, ...args], { stdio: "ignore" });
  const samples: number[] = [];
  for (let run = 0; run < RUNS; run += 1) {
    const started = process.hrtime.bigint();
    const result = spawnSync(process.execPath, [cli.entry, ...args], { stdio: "ignore", env: { ...process.env, CI: "true" } });
    samples.push(Number(process.hrtime.bigint() - started) / 1e6);
    expect(result.status).toBe(0);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return { median: sorted[Math.floor(RUNS / 2)], samples };
}

describe("cold start", () => {
  it.each([
    [["--version"]],
    [["options", "--json"]],
  ])(`praxiflow %s starts within ${COLD_START_BUDGET_MS} ms (median of ${RUNS} runs)`, (args) => {
    const { median, samples } = medianStartup(args);
    expect(median, `samples: ${samples.map((sample) => sample.toFixed(0)).join(", ")} ms`).toBeLessThan(COLD_START_BUDGET_MS);
  }, 60_000);
});
