import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import { buildConfigSchema, RULES_NOT_IN_SCHEMA } from "../../src/cli/jsonSchema";
import { REQUESTABLE_CAPABILITIES } from "../../src/config/capabilities";
import { mergeConfig } from "../../src/config/preset";
import { validateConfig } from "../../src/config/schema";
import { parseConfigV4 } from "../../src/config/v4";

/*
 * The JSON Schema must refuse what praxiflow refuses. The CLI's verdict here
 * is validateConfig, what `praxiflow --config` runs before it writes anything:
 * the version 4 validator plus what this build cannot compose yet. The only
 * refusals the schema may miss are the ones RULES_NOT_IN_SCHEMA lists (and the
 * schema's $comment repeats); each has a witness below.
 */

type Raw = Record<string, unknown>;

const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });
const schema = buildConfigSchema();
const schemaAccepts = ajv.compile(schema);

function cliVerdict(config: unknown): { ok: boolean; message?: string } {
  try {
    validateConfig(config);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
}

/** mulberry32: a small seeded generator, so a failure is reproducible. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["app", "app", "app", "app", "shop-api", "My_App", "my.app", "app_1", "1app", "app-", "a".repeat(41), "Orders"];
const TARGETS = ["vercel", "netlify", "railway", "render", "docker"];

function generate(r: () => number): Raw {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const some = <T>(list: readonly T[], p: number): T[] => list.filter(() => r() < p);
  const shape = pick(["fullstack", "backend", "frontend"]);
  const config: Raw = { schemaVersion: 4, name: pick(NAMES), shape };
  if (r() < 0.88) config.packageManager = pick(["npm", "pnpm", "yarn", "bun"]);
  if (r() < 0.15) config.packageManagerVersion = pick(["1.22.22", "11.6.2"]);
  if (shape === "backend" ? r() < 0.04 : r() < 0.97) {
    config.frontend = {
      framework: pick(["next", "vite", "vue", "astro", "angular"]),
      language: r() < 0.8 ? "typescript" : "javascript",
      ui: r() < 0.75 ? { mode: "starter" } : { mode: "template", style: "quanta" },
      deployment: some(TARGETS, 0.2),
    };
  }
  if (shape === "frontend" ? r() < 0.03 : r() < 0.97) {
    const extra = r() < 0.04 ? [pick(["jwt-auth", "kubernetes", "terraform", "social-auth"])] : [];
    const requested = [...some(REQUESTABLE_CAPABILITIES, 0.07), ...extra];
    if (r() < 0.55) {
      config.backend = {
        architecture: "server",
        stack: pick(["express", "express", "django", "gin"]),
        auth: { provider: pick(["none", "jwt", "jwt", "clerk", "supabase"]), social: r() < 0.2, fineGrained: r() < 0.2 },
        capabilities: { requested },
        infrastructure: { kubernetes: r() < 0.2, terraform: r() < 0.15 ? pick(["aws", "azure", "gcp"]) : null },
        deployment: some(TARGETS, 0.2),
      };
    } else {
      config.backend = {
        architecture: "serverless",
        platform: pick(["convex", "supabase"]),
        auth: { provider: r() < 0.03 ? "jwt" : pick(["platform", "clerk"]), social: r() < 0.25, fineGrained: r() < 0.25 },
        capabilities: { requested },
        environments: pick([["dev", "prod"], ["dev", "prod"], ["dev", "prod", "preview"], ["dev"], ["prod", "dev", "dev"]]),
      };
    }
  }
  return config;
}

describe("the JSON Schema and the CLI agree on every refusal", () => {
  it("over a generated set of configurations", () => {
    const r = random(20261223);
    const disagreements: string[] = [];
    let accepted = 0;
    let refused = 0;
    let withResolved = 0;
    for (let index = 0; index < 6000; index += 1) {
      const config = generate(r);
      const samples = [config];
      const verdict = cliVerdict(config);
      // An accepted record again with the resolved capabilities Praxis computes, as Praxis writes it.
      if (verdict.ok && config.backend && r() < 0.3) {
        const resolved = parseConfigV4(config).backend?.capabilities.resolved;
        samples.push({ ...config, backend: { ...(config.backend as Raw), capabilities: { ...((config.backend as Raw).capabilities as Raw), resolved } } });
        withResolved += 1;
      }
      for (const sample of samples) {
        const cli = sample === config ? verdict : cliVerdict(sample);
        if (cli.ok) accepted += 1;
        else refused += 1;
        if (cli.ok !== schemaAccepts(sample)) {
          disagreements.push(`${cli.ok ? "CLI accepts, schema refuses" : `CLI refuses (${cli.message}), schema accepts`}: ${JSON.stringify(sample)}`);
        }
      }
    }
    expect(disagreements.slice(0, 5)).toEqual([]);
    expect(accepted).toBeGreaterThan(800);
    expect(refused).toBeGreaterThan(800);
    expect(withResolved).toBeGreaterThan(100);
  });

  const server = (backend: Raw, rest: Raw = {}): Raw => ({
    schemaVersion: 4,
    name: "api",
    shape: "backend",
    backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, ...backend },
    packageManager: "npm",
    ...rest,
  });
  const serverless = (backend: Raw, frontend?: Raw, rest: Raw = {}): Raw => ({
    schemaVersion: 4,
    name: "notes",
    shape: frontend ? "fullstack" : "backend",
    backend: { architecture: "serverless", platform: "supabase", auth: { provider: "clerk" }, ...backend },
    ...(frontend ? { frontend: { framework: "next", ...frontend } } : {}),
    packageManager: "npm",
    ...rest,
  });

  // One configuration per refusal in config/v4.ts, config/capabilities.ts,
  // config/name.ts and config/transition.ts, with the CLI's own reason.
  it.each<[string, Raw, RegExp]>([
    ["Clerk on Supabase with social sign-in", serverless({ auth: { provider: "clerk", social: true } }), /Clerk includes social sign-in/],
    ["Clerk on Convex with social sign-in", serverless({ platform: "convex", auth: { provider: "clerk", social: true } }), /Clerk includes social sign-in/],
    ["Clerk on Supabase with search", serverless({ capabilities: { requested: ["search"] } }), /search keys its documents/],
    ["Clerk on Supabase with realtime", serverless({ capabilities: { requested: ["realtime"] } }), /realtime keys its messages/],
    ["Clerk on Supabase with object-storage", serverless({ capabilities: { requested: ["object-storage"] } }), /object-storage keys its folder policies/],
    ["Clerk on Supabase with fine-grained permissions", serverless({ auth: { provider: "clerk", fineGrained: true } }), /fine-grained-auth puts roles/],
    ["Clerk on Supabase beside Vue", serverless({}, { framework: "vue" }), /Clerk on Supabase needs a frontend/],
    ["Clerk on Convex beside Angular", serverless({ platform: "convex" }, { framework: "angular" }), /Clerk on Convex is wired through ConvexProviderWithClerk/],
    ["a capability that does not apply on Supabase", serverless({ auth: { provider: "platform" }, capabilities: { requested: ["kafka"] } }), /platform-managed/],
    ["compliance-audit on Convex", serverless({ platform: "convex", auth: { provider: "platform" }, capabilities: { requested: ["compliance-audit"] } }), /platform-managed/],
    ["a frontend Docker image beside Convex", serverless({ platform: "convex", auth: { provider: "platform" } }, { deployment: ["docker"] }), /not available yet/],
    ["serverless environments without prod", serverless({ auth: { provider: "platform" }, environments: ["dev"] }), /must include prod/],
    ["Clerk on Django", server({ stack: "django", auth: { provider: "clerk" } }, { packageManager: undefined }), /not available yet/],
    ["Supabase Auth on Gin", server({ stack: "gin", auth: { provider: "supabase" } }, { packageManager: undefined }), /not available yet/],
    ["Railway for Gin on its own", server({ stack: "gin", deployment: ["railway"] }, { packageManager: undefined }), /railway needs Node/],
    ["Clerk with social sign-in on Express", server({ auth: { provider: "clerk", social: true } }), /Clerk includes social sign-in/],
    ["fine-grained permissions without JWT", server({ auth: { provider: "none", fineGrained: true } }), /fine-grained permissions build on/],
    ["edge-protection without a cloud", server({ capabilities: { requested: ["edge-protection"] } }), /needs Terraform/],
    ["an authentication capability in requested", server({ capabilities: { requested: ["jwt-auth"] } }), /./],
    ["packageManager on Django alone", server({ stack: "django" }), /packageManager applies to Node parts/],
    ["no packageManager on Express", server({}, { packageManager: undefined }), /packageManager is required/],
    ["packageManagerVersion without packageManager", server({ stack: "gin" }, { packageManager: undefined, packageManagerVersion: "11.6.2" }), /only allowed with packageManager/],
    ["a non-npm name beside a frontend", { schemaVersion: 4, name: "My_App", shape: "frontend", frontend: { framework: "vite" }, packageManager: "npm" }, /npm package name/],
    ["a dotted name on Gin", server({ stack: "gin" }, { name: "my.api", packageManager: undefined }), /Docker Compose project name/],
    ["a Python-invalid name on Django", server({ stack: "django" }, { name: "api-", packageManager: undefined }), /Python package name/],
    ["a long name with Kubernetes", server({ infrastructure: { kubernetes: true } }, { name: "a".repeat(41) }), /Kubernetes/],
    ["a name starting with a digit with Terraform", server({ infrastructure: { kubernetes: false, terraform: "aws" } }, { name: "1api" }), /Kubernetes|Terraform/],
    ["a long name with autoscaling (Kubernetes by implication)", server({ capabilities: { requested: ["autoscaling"] } }, { name: "a".repeat(41) }), /Kubernetes/],
  ])("both refuse %s", (_label, raw, reason) => {
    const config = JSON.parse(JSON.stringify(raw)) as Raw;
    const cli = cliVerdict(config);
    expect(cli.ok).toBe(false);
    expect(cli.message).toMatch(reason);
    expect(schemaAccepts(config), JSON.stringify(config)).toBe(false);
  });

  it("lists, in the schema's $comment, each refusal it cannot express", () => {
    const comment = String((schema as Raw).$comment);
    expect(RULES_NOT_IN_SCHEMA.map((entry) => entry.id)).toEqual(["resolved-closure", "preset-merge"]);
    for (const entry of RULES_NOT_IN_SCHEMA) {
      expect(comment).toContain(`(${entry.id}) ${entry.rule}`);
    }
  });

  it("resolved-closure: a wrong resolved list is refused only by the CLI", () => {
    const config = server({ capabilities: { requested: ["background-jobs"], resolved: ["background-jobs"] } });
    expect(cliVerdict(config)).toMatchObject({ ok: false, message: expect.stringMatching(/resolved does not match/) });
    expect(schemaAccepts(config)).toBe(true);
    // The same list in another order is refused too.
    const reordered = server({ capabilities: { requested: ["background-jobs"], resolved: ["background-jobs", "jwt-auth", "redis-cache"] } });
    expect(cliVerdict(reordered).ok).toBe(false);
    expect(schemaAccepts(reordered)).toBe(true);
  });

  it("preset-merge: facts split across a preset and its base are checked only on the merged configuration", () => {
    const base = { schemaVersion: 4, name: "team", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } }, packageManager: "npm" };
    const preset = { extends: "./team.json", name: "orders", backend: { stack: "gin" } };
    expect(schemaAccepts(base)).toBe(true);
    expect(schemaAccepts(preset)).toBe(true);
    const { extends: _extends, ...own } = preset;
    expect(cliVerdict(mergeConfig(base, own))).toMatchObject({ ok: false, message: expect.stringMatching(/packageManager applies to Node parts/) });
  });
});
