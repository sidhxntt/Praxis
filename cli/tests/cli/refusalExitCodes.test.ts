import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CONSTRAINTS } from "../../src/cli/catalog";
import type { CreateCommand } from "../../src/cli/command";
import { EXIT_CODES, exitCodeFor } from "../../src/cli/exitCodes";
import { errorDocument, ReportedError } from "../../src/cli/output";
import { runCli } from "../../src/cli/run";
import { CAPABILITIES, REQUESTABLE_CAPABILITIES, Capability } from "../../src/config/capabilities";
import { validateConfig } from "../../src/config/schema";
import { FRONTEND_FRAMEWORKS_V4 } from "../../src/config/v4";
import { runCreate } from "../../src/workflow/runCreate";

/*
 * Every configuration Praxis refuses is a usage error (spec 11.5): exit code
 * 2, and with --json a stable code an agent can branch on. Before 2.0.0 some
 * compatibility refusals (Clerk beside Vue on Convex, social sign-in beside
 * Clerk on a platform, the Clerk-on-Supabase capability refusals) were plain
 * errors: exit 1 and code "error".
 */

type Raw = Record<string, unknown>;

/** The --json codes a refused configuration may carry. */
const REFUSAL_CODES = ["invalid_config", "invalid_value", "not_available"];

function refusal(config: unknown): unknown {
  try {
    validateConfig(config);
  } catch (error) {
    return error;
  }
  throw new Error(`expected a refusal: ${JSON.stringify(config)}`);
}

function expectUsageRefusal(error: unknown): void {
  expect(exitCodeFor(error)).toBe(EXIT_CODES.usage);
  const document = errorDocument(error) as { ok: boolean; error: { code: string } };
  expect(document.ok).toBe(false);
  expect(REFUSAL_CODES).toContain(document.error.code);
}

const server = (backend: Raw, rest: Raw = {}): Raw => ({
  schemaVersion: 4,
  name: "api",
  shape: "backend",
  backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, ...backend },
  packageManager: "npm",
  ...rest,
});

const serverless = (platform: "convex" | "supabase", backend: Raw, frontend?: Raw): Raw => ({
  schemaVersion: 4,
  name: "notes",
  shape: frontend ? "fullstack" : "backend",
  backend: { architecture: "serverless", platform, auth: { provider: "clerk" }, ...backend },
  ...(frontend ? { frontend: { framework: "next", ...frontend } } : {}),
  packageManager: "npm",
});

describe("every configuration refusal exits 2 (spec 11.5)", () => {
  it("Clerk on a serverless platform: each framework, social sign-in and capability the catalog refuses", () => {
    let walked = 0;
    for (const [platform, rule] of Object.entries(CONSTRAINTS.clerkOnServerless) as [
      "convex" | "supabase",
      { frameworks: readonly string[]; includesSocial: boolean; refusals: Partial<Record<Capability, string>> },
    ][]) {
      for (const framework of FRONTEND_FRAMEWORKS_V4.filter((item) => !rule.frameworks.includes(item))) {
        const language = framework === "angular" ? { language: "typescript" } : {};
        expectUsageRefusal(refusal(serverless(platform, {}, { framework, ...language })));
        walked += 1;
      }
      if (rule.includesSocial) {
        expectUsageRefusal(refusal(serverless(platform, { auth: { provider: "clerk", social: true } })));
        walked += 1;
      }
      for (const capability of Object.keys(rule.refusals) as Capability[]) {
        const backend = capability === "fine-grained-auth"
          ? { auth: { provider: "clerk", fineGrained: true } }
          : { capabilities: { requested: [capability] } };
        const error = refusal(serverless(platform, backend));
        expect((error as Error).message).toBe(rule.refusals[capability]);
        expectUsageRefusal(error);
        walked += 1;
      }
    }
    // Convex: vue, astro, angular, social. Supabase: the same four and search, realtime, object-storage, fine-grained-auth.
    expect(walked).toBe(12);
  });

  it("each capability a serverless platform refuses", () => {
    let walked = 0;
    for (const [platform, refusals] of Object.entries(CONSTRAINTS.serverlessRefusals) as ["convex" | "supabase", Partial<Record<Capability, string>>][]) {
      for (const capability of Object.keys(refusals) as Capability[]) {
        const backend = capability === "jwt-auth"
          ? { auth: { provider: "jwt" } }
          : REQUESTABLE_CAPABILITIES.includes(capability)
            ? { auth: { provider: "platform" }, capabilities: { requested: [capability] } }
            : undefined;
        if (!backend) continue; // kubernetes and terraform: no serverless field chooses them
        expectUsageRefusal(refusal(serverless(platform, backend)));
        walked += 1;
      }
    }
    expect(walked).toBeGreaterThan(20);
  });

  it("each module that is not available, from constraints.notAvailableYet", () => {
    const witnesses: Record<string, Raw> = {
      "auth.clerk": server({ stack: "django", auth: { provider: "clerk" } }, { packageManager: undefined }),
      "auth.supabase": server({ stack: "gin", auth: { provider: "supabase" } }, { packageManager: undefined }),
      "capability.*": server({}),
      "deployment.docker": serverless("convex", { auth: { provider: "platform" } }, { deployment: ["docker"] }),
    };
    for (const entry of CONSTRAINTS.notAvailableYet) {
      // capability.* on Supabase is reached only through a capability the platform refuses, walked above.
      if (entry.module === "capability.*") continue;
      const witness = witnesses[entry.module];
      expect(witness, `a witness for ${entry.module}`).toBeDefined();
      expectUsageRefusal(refusal(witness));
    }
  });

  // One configuration per compatibility rule in config/v4.ts, config/name.ts,
  // config/normalize.ts and config/legacy.ts.
  it.each<[string, unknown]>([
    ["a configuration that is not an object", []],
    ["a backend project without a backend", { schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm" }],
    ["a backend in a frontend project", { ...server({}), shape: "frontend", frontend: { framework: "next" } }],
    ["a frontend project without a frontend", { schemaVersion: 4, name: "site", shape: "frontend", packageManager: "npm" }],
    ["a frontend in a backend project", { ...server({}), frontend: { framework: "next" } }],
    ["Angular in JavaScript", { schemaVersion: 4, name: "site", shape: "frontend", frontend: { framework: "angular", language: "javascript" }, packageManager: "npm" }],
    ["an unknown hero", { schemaVersion: 4, name: "site", shape: "frontend", frontend: { framework: "vue", ui: { mode: "template", style: "nonesuch" } }, packageManager: "npm" }],
    ["a backend host on the frontend side", { schemaVersion: 4, name: "site", shape: "frontend", frontend: { framework: "next", deployment: ["render"] }, packageManager: "npm" }],
    ["an unknown deployment target", server({ deployment: ["heroku"] })],
    ["a repeated deployment target", server({ deployment: ["docker", "docker"] })],
    ["jwt-auth in requested", server({ capabilities: { requested: ["jwt-auth"] } })],
    ["kubernetes in requested", server({ capabilities: { requested: ["kubernetes"] } })],
    ["terraform in requested", server({ capabilities: { requested: ["terraform"] } })],
    ["a repeated capability", server({ capabilities: { requested: ["sentry", "sentry"] } })],
    ["a wrong resolved list", server({ capabilities: { requested: ["background-jobs"], resolved: ["background-jobs"] } })],
    ["Clerk with social sign-in on Express", server({ auth: { provider: "clerk", social: true } })],
    ["Supabase Auth with social sign-in on Express", server({ auth: { provider: "supabase", social: true } })],
    ["fine-grained permissions without JWT", server({ auth: { provider: "none", fineGrained: true } })],
    ["edge-protection without a cloud", server({ capabilities: { requested: ["edge-protection"] } })],
    ["Railway for Gin on its own", server({ stack: "gin", deployment: ["railway"] }, { packageManager: undefined })],
    ["no packageManager on Express", server({}, { packageManager: undefined })],
    ["packageManager on Django alone", server({ stack: "django" })],
    ["packageManagerVersion without packageManager", server({ stack: "gin" }, { packageManager: undefined, packageManagerVersion: "11.6.2" })],
    ["Yarn 2", server({}, { packageManager: "yarn", packageManagerVersion: "4.5.0" })],
    ["serverless environments without prod", serverless("supabase", { auth: { provider: "platform" }, environments: ["dev"] })],
    ["repeated serverless environments", serverless("supabase", { auth: { provider: "platform" }, environments: ["dev", "prod", "dev"] })],
    ["an unknown key", server({}, { colour: "blue" })],
    ["a missing name", { ...server({}), name: undefined }],
    ["a name with a capital letter beside a frontend", { schemaVersion: 4, name: "My_App", shape: "frontend", frontend: { framework: "vite" }, packageManager: "npm" }],
    ["a long name with Kubernetes", server({ infrastructure: { kubernetes: true } }, { name: "a".repeat(41) })],
    ["a newer schema version", { ...server({}), schemaVersion: 5 }],
    ["a 1.x record without a frontend", { schemaVersion: 3, name: "site", projectType: "frontend", language: "typescript", deployment: [], packageManager: "npm" }],
    ["a 1.x record with Vercel and no frontend", { schemaVersion: 3, name: "api", projectType: "backend", language: "typescript", backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" }, deployment: ["vercel"], packageManager: "npm" }],
    ["a 1.x Pro record with cloud and no Terraform", { schemaVersion: 3, name: "api", projectType: "pro-backend", pro: { stack: "python-django", requestedCapabilities: [], resolvedCapabilities: [], cloud: "aws" } }],
  ])("%s", (_label, config) => {
    expectUsageRefusal(refusal(config));
  });

  it("over a generated set of configurations, every refusal", () => {
    let state = 20261223;
    const r = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
    const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
    let refused = 0;
    for (let index = 0; index < 3000; index += 1) {
      const platform = pick(["convex", "supabase"] as const);
      const framework = pick(FRONTEND_FRAMEWORKS_V4);
      const config = r() < 0.5
        ? serverless(
          platform,
          {
            auth: { provider: pick(["platform", "clerk", "jwt"]), social: r() < 0.3, fineGrained: r() < 0.3 },
            capabilities: { requested: CAPABILITIES.filter(() => r() < 0.06) },
            environments: pick([["dev", "prod"], ["dev"], ["dev", "prod", "preview"]]),
          },
          { framework, language: r() < 0.8 ? "typescript" : "javascript", deployment: r() < 0.2 ? ["docker"] : [] },
        )
        : server(
          {
            stack: pick(["express", "django", "gin"]),
            auth: { provider: pick(["none", "jwt", "clerk", "supabase"]), social: r() < 0.3, fineGrained: r() < 0.3 },
            capabilities: { requested: CAPABILITIES.filter(() => r() < 0.06) },
            infrastructure: { kubernetes: r() < 0.2, terraform: r() < 0.1 ? "aws" : null },
            deployment: r() < 0.2 ? ["railway"] : [],
          },
          r() < 0.3 ? { packageManager: undefined } : {},
        );
      let error: unknown;
      try {
        validateConfig(config);
        continue;
      } catch (caught) {
        error = caught;
      }
      refused += 1;
      expect(exitCodeFor(error), `${(error as Error).message}\n${JSON.stringify(config)}`).toBe(EXIT_CODES.usage);
      expect(REFUSAL_CODES).toContain((errorDocument(error) as { error: { code: string } }).error.code);
    }
    expect(refused).toBeGreaterThan(1000);
  });

  it("no configuration module throws a plain Error a refusal could hide behind", () => {
    for (const file of ["v4", "legacy", "normalize", "name", "preset", "load"]) {
      const source = readFileSync(path.resolve(__dirname, `../../src/config/${file}.ts`), "utf8");
      expect(source, `src/config/${file}.ts`).not.toMatch(/new Error\(/);
    }
  });
});

describe("flag refusals through praxiflow create --json", () => {
  async function run(args: string[]): Promise<{ exitCode: number; document: { ok: boolean; error: { code: string; message: string } } }> {
    const written: string[] = [];
    const failure = await runCli(args, {
      create: (command, context) => runCreate(command as CreateCommand, context, { cwd: os.tmpdir() }),
      write: (text) => written.push(text),
      warn: () => {},
    }).then(() => undefined, (error: unknown) => error);
    expect(failure).toBeInstanceOf(ReportedError);
    return { exitCode: (failure as ReportedError).exitCode, document: JSON.parse(written.at(-1) ?? "{}") };
  }

  it.each<[string, string[], RegExp]>([
    ["Clerk with Vue on Convex", ["--architecture", "serverless", "--platform", "convex", "--auth", "clerk", "--framework", "vue"], /Clerk on Convex/],
    ["Clerk with Astro on Convex", ["--architecture", "serverless", "--platform", "convex", "--auth", "clerk", "--framework", "astro"], /Clerk on Convex/],
    ["Clerk with Angular on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--framework", "angular"], /Clerk on Supabase/],
    ["social sign-in beside Clerk on Convex", ["--architecture", "serverless", "--platform", "convex", "--auth", "clerk", "--auth-options", "social"], /Clerk includes social sign-in/],
    ["social sign-in beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--auth-options", "social"], /Clerk includes social sign-in/],
    ["search beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--capabilities", "search"], /search keys its documents/],
    ["realtime beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--capabilities", "realtime"], /realtime keys its messages/],
    ["object-storage beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--capabilities", "object-storage"], /object-storage keys/],
    ["fine-grained permissions beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--auth-options", "fine-grained"], /fine-grained-auth puts roles/],
    ["Clerk with social sign-in on Express", ["--type", "backend", "--auth", "clerk", "--auth-options", "social"], /Clerk includes social sign-in/],
  ])("%s exits 2 with code invalid_config", async (_label, flags, reason) => {
    const { exitCode, document } = await run(["notes", ...flags, "--no-install", "--no-git", "--dry-run", "--json"]);
    expect(document.ok).toBe(false);
    expect(document.error.message).toMatch(reason);
    expect(document.error.code).toBe("invalid_config");
    expect(exitCode).toBe(EXIT_CODES.usage);
  });
});
