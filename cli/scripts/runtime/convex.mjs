// Convex targets of the runtime harness (kind "convex"): install the
// generated project, run the feature generators a target lists, run the
// project's own `praxiflow verify` (lint, types, tests, a push to a local
// backend with the rate-limit and idempotency probes), the Convex capability
// specs (capabilities/platforms/convex.mjs) and, for a full-stack target, the
// frontend build. No Convex account and no secrets: every backend is an
// anonymous local one in the target's own folder.

import path from "node:path";
import { capture, cliRoot, log } from "./lib.mjs";
import { convexSpecCapabilities, runConvexSpecs } from "./capabilities/platforms/convex.mjs";

const PRAXIFLOW = path.join(cliRoot, "dist", "index.js");

async function praxiflow(project, args, timeout = 20 * 60_000) {
  const result = await capture("node", [PRAXIFLOW, ...args], { cwd: project, timeout });
  if (result.code !== 0) throw new Error(`praxiflow ${args.join(" ")} exited with ${result.code}\n${result.output.slice(-4000)}`);
  return result.output;
}

export async function verifyConvex(target, project, checks, context) {
  await checks.step("npm install", async () => {
    const result = await capture("npm", ["install", "--no-audit", "--no-fund"], { cwd: project, timeout: 20 * 60_000 });
    if (result.code !== 0) throw new Error(`npm install failed\n${result.output.slice(-3000)}`);
  });
  for (const command of target.generators ?? []) {
    await checks.step(`praxiflow add ${command.join(" ")}`, () => praxiflow(project, ["add", ...command]));
  }
  await checks.step("praxiflow verify (full, local Convex backend)", async () => {
    const output = await praxiflow(project, ["verify", "--json"], 30 * 60_000).catch((error) => {
      throw new Error(String(error.message).slice(-4000));
    });
    const report = JSON.parse(output.slice(output.indexOf("{")));
    if (!report.ok) throw new Error(`verify failed: ${JSON.stringify(report.steps.filter((step) => !step.ok)).slice(0, 4000)}`);
    log(`verify: ${report.steps.length} steps passed`);
  });
  if (target.specs) {
    const resolved = context.config.backend?.capabilities?.resolved ?? [];
    const capabilities = resolved.filter((capability) => convexSpecCapabilities().includes(capability));
    const results = await checks.step(`Convex capability specs: ${capabilities.join(", ")}`, async () => {
      const outcome = await runConvexSpecs(project, capabilities);
      const failed = outcome.filter((result) => result.status !== "passed");
      if (failed.length) throw new Error(`specs failed: ${failed.map((result) => `${result.capability} (${result.probes.find((probe) => probe.status === "failed")?.detail ?? result.status})`).join("; ")}`);
      return outcome;
    });
    checks.result.capabilities.push(...results);
  }
  if (target.build) {
    await checks.step("frontend build", async () => {
      const result = await capture("npm", ["run", "build"], { cwd: project, timeout: 20 * 60_000 });
      if (result.code !== 0) throw new Error(`npm run build failed\n${result.output.slice(-3000)}`);
    });
  }
}
