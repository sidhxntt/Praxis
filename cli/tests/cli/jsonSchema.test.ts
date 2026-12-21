import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { buildConfigSchema, formatConfigSchema } from "../../src/cli/jsonSchema";
import { runCli } from "../../src/cli/run";
import { REQUESTABLE_CAPABILITIES } from "../../src/config/capabilities";
import { configSchemaUrl, toConfigRecord } from "../../src/config/record";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { parseConfigV4 } from "../../src/config/v4";
import packageJson from "../../package.json";

const cliRoot = path.resolve(__dirname, "../..");
// Strict about unknown keywords; conditions may omit "type" (they only apply to objects anyway).
const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });
const validateSchema = ajv.compile(buildConfigSchema());

/** The schema's authority: the version 4 validator (the engine view adds what this build cannot compose yet). */
function praxisAccepts(config: Record<string, unknown>): boolean {
  try {
    parseConfigV4(config);
    return true;
  } catch {
    return false;
  }
}

function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);
}

type Raw = Record<string, unknown>;

describe("praxis.config.json JSON Schema (schema version 4)", () => {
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

  it("describes schema version 4, with a discriminated backend", () => {
    const schema = buildConfigSchema() as { properties: Record<string, Raw> };
    expect(schema.properties.schemaVersion).toMatchObject({ const: 4 });
    expect(schema.properties).toHaveProperty("shape");
    expect(schema.properties).not.toHaveProperty("projectType");
    const branches = (schema.properties.backend as { anyOf: Array<{ properties: Record<string, Raw> }> }).anyOf;
    expect(branches.map((branch) => branch.properties.architecture.const)).toEqual(["server", "serverless"]);
    expect(branches[0].properties.stack).toMatchObject({ enum: ["express", "django", "gin"] });
    expect(branches[1].properties.platform).toMatchObject({ enum: ["convex", "supabase"] });
  });

  it("accepts the records Praxis writes, including their $schema key", () => {
    for (const config of [
      quickConfig("acme"),
      { schemaVersion: 3, name: "api", projectType: "pro-backend", pro: { stack: "go-gin", requestedCapabilities: ["kubernetes", "terraform"], resolvedCapabilities: ["kubernetes", "terraform", "autoscaling", "high-availability", "edge-protection", "database-resilience", "cloud-secrets"], cloud: "gcp" } },
    ]) {
      const record = toConfigRecord(validateConfig(config), "2.0.0");
      expect(record.$schema).toBe(configSchemaUrl("2.0.0"));
      expect(validateSchema(record), JSON.stringify(validateSchema.errors)).toBe(true);
      // And Praxis reads its own record back.
      expect(praxisAccepts(record)).toBe(true);
    }
  });

  it("agrees with the validator on full-stack, frontend and Express combinations", () => {
    const disagreements: string[] = [];
    let checked = 0;
    for (const shape of ["fullstack", "frontend", "backend"]) {
      for (const language of ["typescript", "javascript"]) {
        for (const framework of shape === "backend" ? [undefined] : ["next", "vue", "angular"]) {
          for (const ui of shape === "backend" ? [undefined] : [{ mode: "starter" }, { mode: "template", style: "quanta" }]) {
            for (const auth of shape === "frontend" ? [undefined] : [
              { provider: "none" }, { provider: "jwt", fineGrained: true }, { provider: "clerk", social: true }, { provider: "supabase" },
            ]) {
              for (const front of shape === "backend" ? [undefined] : subsets(["vercel", "netlify", "railway", "docker"])) {
                for (const back of shape === "frontend" ? [undefined] : [[], ["render"], ["netlify"], ["docker", "railway"]]) {
                  const config: Raw = { schemaVersion: 4, name: "app", shape, packageManager: "pnpm" };
                  if (framework) config.frontend = { framework, language, ui, deployment: front };
                  if (auth) config.backend = { architecture: "server", stack: "express", auth, deployment: back };
                  checked += 1;
                  if (praxisAccepts(config) !== validateSchema(config)) disagreements.push(JSON.stringify(config));
                }
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(2000);
    expect(disagreements.slice(0, 5)).toEqual([]);
  });

  it("agrees with the validator on server and serverless backends and their capabilities", () => {
    const samples: Raw[] = [];
    for (const stack of ["django", "gin"]) {
      for (const capability of [...REQUESTABLE_CAPABILITIES, "jwt-auth", "kubernetes", undefined]) {
        for (const terraform of [null, "aws"]) {
          for (const kubernetes of [false, true]) {
            samples.push({
              schemaVersion: 4,
              name: "api",
              shape: "backend",
              backend: {
                architecture: "server",
                stack,
                auth: { provider: "jwt" },
                capabilities: { requested: capability ? [capability] : [] },
                infrastructure: { kubernetes, terraform },
              },
            });
          }
        }
      }
      // A Django or Gin backend on its own has no package manager.
      samples.push({ schemaVersion: 4, name: "api", shape: "backend", backend: { architecture: "server", stack, auth: { provider: "none" } }, packageManager: "npm" });
    }
    for (const platform of ["convex", "supabase"]) {
      for (const capability of [...REQUESTABLE_CAPABILITIES, undefined]) {
        for (const environments of [["dev", "prod"], ["dev"], ["dev", "prod", "preview"]]) {
          samples.push({
            schemaVersion: 4,
            name: "notes",
            shape: "backend",
            backend: { architecture: "serverless", platform, auth: { provider: "platform" }, capabilities: { requested: capability ? [capability] : [] }, environments },
            packageManager: "npm",
          });
        }
      }
      samples.push({ schemaVersion: 4, name: "notes", shape: "backend", backend: { architecture: "serverless", platform, auth: { provider: "jwt" } }, packageManager: "npm" });
      samples.push({ schemaVersion: 4, name: "notes", shape: "backend", backend: { architecture: "serverless", platform, auth: { provider: "clerk" } } });
    }
    const disagreements = samples.filter((config) => praxisAccepts(config) !== validateSchema(config));
    expect(disagreements.slice(0, 3)).toEqual([]);
    expect(samples.some((config) => praxisAccepts(config))).toBe(true);
    expect(samples.some((config) => !praxisAccepts(config))).toBe(true);
  });

  it.each([
    [{ schemaVersion: 4, name: "app", shape: "frontend", frontend: { framework: "svelte" }, packageManager: "npm" }],
    [{ schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm", surprise: true }],
    [{ schemaVersion: 4, name: "My App", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" }],
    [{ schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "server", stack: "express", database: "mongo", auth: { provider: "none" } }, packageManager: "npm" }],
    [{ schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "server", stack: "rust", auth: { provider: "none" } }, packageManager: "npm" }],
    [{ schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "lambda" }, packageManager: "npm" }],
    [{ schemaVersion: 3, name: "app", shape: "backend", backend: { architecture: "server", stack: "gin", auth: { provider: "none" } } }],
  ])("rejects what the validator rejects: %j", (config) => {
    expect(praxisAccepts(config)).toBe(false);
    expect(validateSchema(config)).toBe(false);
  });

  it("accepts partial team presets that use extends", () => {
    expect(validateSchema({ extends: "../team.json", name: "orders" })).toBe(true);
    expect(validateSchema({ extends: ["./base.json", "./go.json"], backend: { stack: "gin" } })).toBe(true);
    expect(validateSchema({ extends: "./base.json", backend: { capabilities: { requested: ["sentry"] } } })).toBe(true);
    // Without extends, a partial file is incomplete.
    expect(validateSchema({ name: "orders" })).toBe(false);
    expect(validateSchema({ name: "orders", shape: "backend", backend: { stack: "gin" } })).toBe(false);
  });
});
