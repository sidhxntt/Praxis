import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUTH_CAPABILITIES, serverlessCapabilities } from "../../src/config/capabilities";
import { validateConfig } from "../../src/config/schema";
import { loadSpecs } from "../../src/verify/capabilitySpecs";
import { cleanupScratch, generate } from "../lifecycle/helpers";
// @ts-expect-error -- plain ESM scripts without type declarations
import { CONVEX_SPECS_DIRECTORY, convexRunJson, convexSpecCapabilities } from "../../scripts/runtime/capabilities/platforms/convex.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { ALL_TARGETS, CONVEX_TARGETS } from "../../scripts/runtime/targets.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { projectConfig } from "../../scripts/runtime/verify.mjs";

/**
 * The Convex capability specs (scripts/runtime/capabilities/platforms/convex/):
 * one per capability that applies on Convex, valid for the shared engine, with
 * every variable they set declared by the generated project, and every
 * function they call present in it. The harness runs them against a local
 * backend (convex-capabilities target); the results are in the slice notes.
 */

interface Target { id: string; kind: string; tier: string; mode: string; config: Record<string, unknown>; specs?: boolean; generators?: string[][] }

const specs = loadSpecs(CONVEX_SPECS_DIRECTORY);
let project: string;

beforeAll(async () => {
  const target = (CONVEX_TARGETS as Target[]).find((item) => item.id === "convex-capabilities")!;
  project = await generate(validateConfig({ ...projectConfig(target), installDependencies: undefined, initializeGit: undefined }));
});

afterAll(cleanupScratch);

describe("the Convex capability specs", () => {
  it("cover every capability that applies on Convex, and only those", () => {
    expect(convexSpecCapabilities()).toEqual([...serverlessCapabilities("convex")].sort());
    expect(specs.map((spec) => spec.capability).sort()).toEqual([...serverlessCapabilities("convex")].sort());
  });

  it("set only variables the generated project declares in convex.config.ts and documents in .env.example", async () => {
    const config = await readFile(path.join(project, "convex", "convex.config.ts"), "utf8");
    const example = await readFile(path.join(project, ".env.example"), "utf8");
    for (const spec of specs) {
      for (const name of Object.keys(spec.env)) {
        expect(config, `${spec.capability}: ${name}`).toMatch(new RegExp(`^\\s+${name}:`, "m"));
        expect(example, `${spec.capability}: ${name}`).toMatch(new RegExp(`^${name}=`, "m"));
      }
    }
  });

  it("call functions and read files the generated project has", async () => {
    for (const spec of specs) {
      for (const probe of spec.probes) {
        const functions = [probe.function, probe.trigger?.function].filter((name): name is string => Boolean(name));
        for (const fn of functions) {
          const [file, name] = fn.split(":");
          const source = await readFile(path.join(project, "convex", `${file}.ts`), "utf8");
          expect(source, `${spec.capability} ${probe.id}: ${fn}`).toMatch(new RegExp(`^export const ${name} = `, "m"));
        }
        if (probe.kind === "file") {
          const text = await readFile(path.join(project, ...probe.file!.split("/")), "utf8");
          for (const item of probe.contains ?? []) expect(text, `${spec.capability} ${probe.id}`).toContain(item);
        }
        if (probe.kind === "command") expect(["seed", "load-test", "synthetic-check", "synthetic-check-down"]).toContain(probe.command);
      }
    }
  });

  it("run the project's own npm run load:test, whose k6 container reaches the host's local backend", async () => {
    const harness = await readFile(path.join(CONVEX_SPECS_DIRECTORY, "..", "convex.mjs"), "utf8");
    const executor = harness.slice(harness.indexOf('"load-test":'), harness.indexOf('"synthetic-check":'));
    expect(executor).toContain('capture("npm", ["run", "load:test"]');
    expect(executor).not.toContain("grafana/k6");
    expect(executor).toContain("http://host.docker.internal:${backend.sitePort}");
    const manifest = JSON.parse(await readFile(path.join(project, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(manifest.scripts["load:test"]).toContain("--add-host=host.docker.internal:host-gateway");
    expect(manifest.scripts["load:test"]).toContain("-e BASE_URL -e REQUEST_RATE -e DURATION");
    const script = await readFile(path.join(project, "load-tests", "smoke.js"), "utf8");
    expect(script).toContain('__ENV.BASE_URL || "http://host.docker.internal:3211"');
    expect(script).not.toContain('__ENV.BASE_URL || "http://127.0.0.1');
  });

  it("read a convex run result, and a refusal as its error envelope", () => {
    expect(convexRunJson('{\n  "status": "queued"\n}\n', 0)).toEqual({ status: "queued" });
    expect(convexRunJson("null\n", 0)).toBeNull();
    expect(convexRunJson('✖ Failed to run function "x":\nUncaught AppError: {"status":404,"code":"not_found","message":"Note not found.","details":null,"requestId":null}\n    at notFound', 1))
      .toEqual({ error: { status: 404, code: "not_found", message: "Note not found.", details: null, requestId: null } });
  });
});

describe("the Convex runtime targets", () => {
  it("are valid records: a generator run, every capability with its spec, and the React frontends with and without Clerk", () => {
    const targets = CONVEX_TARGETS as Target[];
    for (const target of targets) {
      expect(ALL_TARGETS).toContain(target);
      expect(() => validateConfig(projectConfig(target)), target.id).not.toThrow();
    }
    const backend = targets.find((target) => target.id === "convex-backend")!;
    expect(backend.generators!.map((command) => command[0])).toEqual(expect.arrayContaining(["resource", "function", "internal", "migration"]));
    const capabilities = validateConfig(projectConfig(targets.find((target) => target.id === "convex-capabilities")!)) as unknown as { serverless: { capabilities: { resolved: string[] } } };
    expect(capabilities.serverless.capabilities.resolved).toEqual(serverlessCapabilities("convex").filter((capability) => (AUTH_CAPABILITIES as readonly string[]).includes(capability) ? capability !== "jwt-auth" : true));
  });
});
