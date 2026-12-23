import { afterEach, describe, expect, it } from "vitest";
import { PraxisConfig } from "../../src/config/schema";
import { addModule } from "../../src/lifecycle/add";
import { runDoctor } from "../../src/lifecycle/doctor";
import { addableModules, addModuleToConfig } from "../../src/lifecycle/modules";
import { readTree } from "../../src/lifecycle/tree";
import { cleanupScratch, flowConfig, generate, proConfig, VERSION, withoutDecisionHistory } from "./helpers";

afterEach(cleanupScratch);

async function snapshot(root: string): Promise<Map<string, string>> {
  const tree = await readTree(root);
  return new Map([...tree].map(([file, value]) => [file, `${value.executable}:${value.contents.toString("base64")}`]));
}

/**
 * For an untouched project, `add` must give exactly what create gives for the
 * config with the module: same files, same bytes, same modes. Doctor must pass
 * on the result (on a sample of results for Pro).
 */
async function expectAddMatchesCreate(base: PraxisConfig, module: string, checkDoctor = true): Promise<boolean> {
  let cloud: string | undefined;
  let target: PraxisConfig;
  try {
    if (base.projectType === "pro-backend" && /needs a cloud/.test(String((() => {
      try {
        addModuleToConfig(base, module);
        return "";
      } catch (error) {
        return error;
      }
    })()))) cloud = "aws";
    const change = addModuleToConfig(base, module, { cloud });
    if (change.alreadyPresent) return false;
    target = change.config;
  } catch {
    return false; // incompatible with this project, refused as create would refuse it
  }
  const project = await generate(base);
  await addModule(module, { cwd: project, cloud, praxisVersion: VERSION, install: false });
  const expected = await generate(target);
  // Decision records are the one difference by design: add keeps 0001 and appends one (spec 10.6).
  const [actual, wanted] = [await withoutDecisionHistory(project), await withoutDecisionHistory(expected)];
  expect(Object.keys(actual), module).toEqual(Object.keys(wanted));
  for (const [file, contents] of Object.entries(wanted)) expect(actual[file], `${module}: ${file}`).toBe(contents);
  if (checkDoctor) {
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.findings.filter((item) => item.severity !== "info"), module).toEqual([]);
  }
  return true;
}

// Each base composes every addable module twice and compares whole trees; a
// project with a frontend also carries foundation.design's 410 kit files, so
// the Next full-stack base needs more than 300 s when the whole suite runs.
describe("add matches create for every module", { timeout: 600_000 }, () => {
  const flowBases: Array<[string, PraxisConfig]> = [
    ["TypeScript backend", flowConfig({ deployment: ["docker"] })],
    ["JavaScript backend with Mongo", flowConfig({
      language: "javascript",
      backend: { framework: "express", database: "mongo", auth: "none", cache: "none" },
    })],
    ["Next fullstack", flowConfig({
      projectType: "fullstack",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: [],
      packageManager: "pnpm",
    })],
    ["Vue frontend", flowConfig({
      projectType: "frontend",
      frontend: { framework: "vue", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: undefined,
    })],
  ];
  it.each(flowBases)("Flow: %s", async (_label, base) => {
    const modules = addableModules(base).filter((module) => !module.startsWith("ui.") || module === "ui.sora");
    let applied = 0;
    for (const module of modules) if (await expectAddMatchesCreate(base, module)) applied += 1;
    expect(applied).toBeGreaterThanOrEqual(2);
  });

  // A sample with every kind of change: implications, settings and go.mod
  // anchors, new services in Compose, Kubernetes and Terraform. Set
  // PRAXIS_FULL_ADD_MATRIX=1 to sweep all 29 capabilities on both stacks.
  const proSample = [
    "pro.capability.background-jobs",
    "pro.capability.fine-grained-auth",
    "pro.capability.realtime",
    "pro.capability.kafka",
    "pro.capability.object-storage",
    "pro.capability.compliance-audit",
    "pro.capability.autoscaling",
    "pro.capability.disaster-recovery",
  ];
  it.each(["python-django", "go-gin"] as const)("Pro %s", async (stack) => {
    const base = proConfig(stack, ["sentry"]);
    const modules = process.env.PRAXIS_FULL_ADD_MATRIX ? addableModules(base) : proSample;
    let applied = 0;
    // Doctor runs on every other result to keep the suite fast; doctor.test.ts covers the rest.
    for (const [index, module] of modules.entries()) {
      if (await expectAddMatchesCreate(base, module, index % 2 === 0)) applied += 1;
    }
    expect(applied).toBe(modules.length - (process.env.PRAXIS_FULL_ADD_MATRIX ? 1 : 0));
  });
});
