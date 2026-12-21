import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { buildConfigSchema, formatConfigSchema } from "../../src/cli/jsonSchema";
import { runCli } from "../../src/cli/run";
import { configSchemaUrl, toConfigRecord } from "../../src/config/record";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { proCapabilities, resolveProCapabilities } from "../../src/config/pro";
import packageJson from "../../package.json";

const cliRoot = path.resolve(__dirname, "../..");
// Strict about unknown keywords; conditions may omit "type" (they only apply to objects anyway).
const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });
const validateSchema = ajv.compile(buildConfigSchema());

function praxisAccepts(config: Record<string, unknown>): boolean {
  try {
    resolveModules(validateConfig(config));
    return true;
  } catch {
    return false;
  }
}

function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);
}

describe("praxis.config.json JSON Schema", () => {
  it("the committed schema file is the generated schema", () => {
    const committed = readFileSync(path.join(cliRoot, "schema", "praxis.config.schema.json"), "utf8");
    expect(committed).toBe(formatConfigSchema());
  });

  it("ships in the npm package at the path the generated $schema points to", () => {
    expect(packageJson.files).toContain("schema/");
    expect(configSchemaUrl("1.5.0")).toBe(
      "https://unpkg.com/praxiflow@1.5.0/schema/praxis.config.schema.json",
    );
  });

  it("praxiflow schema prints the same document", async () => {
    let printed = "";
    await runCli(["schema"], { create: async () => undefined, write: (text) => { printed = text; } });
    expect(`${printed}\n`).toBe(formatConfigSchema());
  });

  it("is a valid draft-07 schema in strict mode", () => {
    expect(ajv.validateSchema(buildConfigSchema())).toBe(true);
  });

  it("accepts the records Praxis writes, including their $schema key", () => {
    const record = toConfigRecord(validateConfig(quickConfig("acme")), "1.5.0");
    expect(record.$schema).toBe(configSchemaUrl("1.5.0"));
    expect(validateSchema(record)).toBe(true);
    // And Praxis reads its own record back.
    expect(praxisAccepts(record)).toBe(true);
  });

  it("agrees with the validator on every Flow combination", () => {
    const disagreements: string[] = [];
    let checked = 0;
    for (const projectType of ["fullstack", "frontend", "backend"]) {
      for (const language of ["typescript", "javascript"]) {
        for (const framework of projectType === "backend" ? [undefined] : ["next", "vite", "vue", "astro", "angular"]) {
          for (const ui of projectType === "backend" ? [undefined] : [{ mode: "starter" }, { mode: "template", style: "quanta" }]) {
            for (const database of projectType === "frontend" ? [undefined] : ["postgres", "mongo", "none"]) {
              for (const auth of projectType === "frontend" ? [undefined] : ["self-hosted", "clerk", "supabase", "none"]) {
                for (const deployment of subsets(["vercel", "netlify", "railway", "render", "docker"])) {
                  const config: Record<string, unknown> = {
                    schemaVersion: 3,
                    name: "app",
                    projectType,
                    language,
                    deployment,
                    packageManager: "pnpm",
                  };
                  if (framework) config.frontend = { framework, styling: "tailwind-shadcn", ui };
                  if (database) config.backend = { framework: "express", database, auth, cache: "redis" };
                  checked += 1;
                  if (praxisAccepts(config) !== validateSchema(config)) {
                    disagreements.push(JSON.stringify(config));
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(4000);
    expect(disagreements.slice(0, 5)).toEqual([]);
  });

  it("agrees with the validator on Pro configurations", () => {
    const samples: Array<Record<string, unknown>> = [];
    for (const stack of ["python-django", "go-gin"]) {
      for (const capability of [...proCapabilities, undefined]) {
        const requested = capability ? [capability] : [];
        const resolved = resolveProCapabilities(requested as never);
        for (const cloud of [undefined, "aws"]) {
          samples.push({
            schemaVersion: 3,
            name: "api",
            projectType: "pro-backend",
            pro: { stack, requestedCapabilities: requested, resolvedCapabilities: resolved, ...(cloud ? { cloud } : {}) },
          });
        }
      }
    }
    const disagreements = samples.filter((config) => praxisAccepts(config) !== validateSchema(config));
    expect(disagreements).toEqual([]);
    expect(samples.some((config) => praxisAccepts(config))).toBe(true);
    expect(samples.some((config) => !praxisAccepts(config))).toBe(true);
  });

  it("offers Netlify as a deployment target for projects with a frontend only", () => {
    const schema = buildConfigSchema() as { properties: { deployment: { items: { enum: string[] } } } };
    expect(schema.properties.deployment.items.enum).toEqual(["vercel", "netlify", "railway", "render", "docker"]);
    const frontend = { schemaVersion: 3, name: "app", projectType: "frontend", language: "typescript", frontend: { framework: "astro", styling: "tailwind-shadcn" }, packageManager: "npm" };
    const backend = { schemaVersion: 3, name: "app", projectType: "backend", language: "typescript", backend: { framework: "express", database: "none", auth: "none", cache: "none" }, packageManager: "npm" };
    for (const deployment of [["netlify"], ["docker", "netlify"], ["vercel", "netlify"]]) {
      expect(validateSchema({ ...frontend, deployment }), deployment.join()).toBe(true);
      expect(praxisAccepts({ ...frontend, deployment }), deployment.join()).toBe(true);
      expect(validateSchema({ ...backend, deployment }), deployment.join()).toBe(false);
      expect(praxisAccepts({ ...backend, deployment }), deployment.join()).toBe(false);
    }
  });

  it.each([
    [{ schemaVersion: 3, name: "app", projectType: "frontend", language: "typescript", frontend: { framework: "svelte", styling: "tailwind-shadcn" }, deployment: [], packageManager: "npm" }],
    [{ schemaVersion: 3, name: "app", projectType: "backend", language: "typescript", backend: { framework: "express", database: "postgres", auth: "none", cache: "none" }, deployment: [], packageManager: "npm", surprise: true }],
    [{ schemaVersion: 3, name: "My App", projectType: "backend", language: "typescript", backend: { framework: "express", database: "postgres", auth: "none", cache: "none" }, deployment: [], packageManager: "npm" }],
    [{ schemaVersion: 3, name: "app", projectType: "pro-backend", language: "typescript", pro: { stack: "go-gin", requestedCapabilities: [], resolvedCapabilities: [] } }],
  ])("rejects what the validator rejects: %j", (config) => {
    expect(praxisAccepts(config)).toBe(false);
    expect(validateSchema(config)).toBe(false);
  });

  it("accepts partial team presets that use extends", () => {
    expect(validateSchema({ extends: "../team.json", name: "orders" })).toBe(true);
    expect(validateSchema({ extends: ["./base.json", "./go.json"], pro: { stack: "go-gin" } })).toBe(true);
    // Without extends, a partial file is incomplete.
    expect(validateSchema({ name: "orders" })).toBe(false);
  });
});
