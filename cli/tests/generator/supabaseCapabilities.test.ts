import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { serverlessCapabilities } from "../../src/config/capabilities";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";
import { runArchitectureCheck } from "../../src/lifecycle/architecture";
import { loadSpecs, probesForStack } from "../../src/verify/capabilitySpecs";
import { cleanupScratch, scratch, VERSION } from "../lifecycle/helpers";

afterAll(cleanupScratch);

const ALL = ["background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "feature-flags", "seed-data", "sentry", "synthetic-monitoring", "load-testing", "compliance-audit"];

function config(overrides: Record<string, unknown> = {}, auth: Record<string, unknown> = { provider: "platform" }, requested: string[] = []) {
  return {
    schemaVersion: 4, name: "notes", shape: "backend", packageManager: "npm", installDependencies: false, initializeGit: false,
    backend: { architecture: "serverless", platform: "supabase", auth, capabilities: { requested } },
    ...overrides,
  };
}

async function generate(value: Record<string, unknown>): Promise<string> {
  return generateProject(value as never, { cwd: await scratch(), praxisVersion: VERSION });
}

const read = (root: string, file: string) => readFileSync(path.join(root, file), "utf8");

describe("the capabilities on Supabase", () => {
  it("each change the project, and every one has Supabase probes in its spec", { timeout: 600_000 }, async () => {
    const plain = await generate(config());
    const files = (root: string) => new Set(Object.keys(JSON.parse(read(root, "praxis.fingerprints.json")).files ?? {}));
    const base = files(plain);
    const specs = loadSpecs();
    for (const capability of serverlessCapabilities("supabase")) {
      const auth = capability === "social-auth" ? { provider: "platform", social: true } : capability === "fine-grained-auth" ? { provider: "platform", fineGrained: true } : { provider: "platform" };
      const requested = capability === "social-auth" || capability === "fine-grained-auth" ? [] : [capability];
      const project = await generate(config({}, auth, requested));
      const changed = [...files(project)].filter((file) => !base.has(file) || read(project, file) !== read(plain, file));
      expect(changed.length, `${capability} changes the project`).toBeGreaterThan(2);
      const spec = specs.find((item) => item.capability === capability)!;
      expect(probesForStack(spec, "supabase").run.length, `${capability} has Supabase probes`).toBeGreaterThan(0);
      // The architecture check passes on every capability's files.
      const check = await runArchitectureCheck(project);
      expect(check.findings.filter((finding) => finding.severity === "error"), capability).toEqual([]);
    }
  });

  it("all together compose, with the types listing the capabilities' tables and the record listing jobs_worker", { timeout: 120_000 }, async () => {
    const project = await generate(config({}, { provider: "platform", social: true, fineGrained: true }, ALL));
    const types = read(project, "types/database.ts");
    for (const name of ['"documents"', '"feature_flags"', '"messages"', '"enqueue_job"', '"has_role"', '"search_documents"']) expect(types).toContain(name);
    const record = JSON.parse(read(project, "praxis.architecture.json"));
    expect(record.features).toEqual(expect.arrayContaining(["health", "jobs_worker", "webhook_example"]));
    expect(record.generators).toContain("job");
    const configToml = read(project, "supabase/config.toml");
    expect(configToml).toContain("[functions.jobs_worker]");
    expect(configToml).toContain("[auth.hook.custom_access_token]");
    expect(configToml).toContain("[auth.external.github]");
    expect(read(project, "supabase/.env.example")).toMatch(/^EMAIL_ENABLED=$/m);
  });
});

describe("Clerk on Supabase", () => {
  it("enables third-party auth and sends the Clerk session token from the Next.js and Vite clients", async () => {
    for (const framework of ["next", "vite"]) {
      const project = await generate(config({ shape: "fullstack", frontend: { framework, language: "typescript" } }, { provider: "clerk" }));
      expect(read(project, "supabase/config.toml")).toContain('[auth.third_party.clerk]\n');
      const client = read(project, framework === "next" ? "frontend/lib/supabase.ts" : "frontend/src/lib/supabase.ts");
      expect(client).toContain("createClient(env.url, env.publishableKey, { accessToken: clerkSessionToken })");
      expect(read(project, "frontend/package.json")).toContain(framework === "next" ? "@clerk/nextjs" : "@clerk/clerk-react");
      expect(existsSync(path.join(project, "supabase/functions/me"))).toBe(false);
      expect(read(project, "supabase/.env.example")).toMatch(/^CLERK_DOMAIN=$/m);
    }
  });

  it("leaves Clerk as the only sign-in: Supabase Auth takes no signups and has no social providers", async () => {
    const project = await generate(config({ shape: "fullstack", frontend: { framework: "next", language: "typescript" } }, { provider: "clerk" }, ["background-jobs", "compliance-audit"]));
    const toml = read(project, "supabase/config.toml");
    const section = (name: string) => {
      const start = toml.indexOf(`\n[${name}]\n`);
      expect(start, name).toBeGreaterThanOrEqual(0);
      const rest = toml.slice(start + name.length + 4);
      const end = rest.search(/^\[/m);
      return end < 0 ? rest : rest.slice(0, end);
    };
    expect(section("auth")).toMatch(/^enable_signup = false$/m);
    expect(section("auth")).not.toMatch(/^enable_signup = true$/m);
    expect(section("auth.email")).toMatch(/^enable_signup = false$/m);
    expect(toml).not.toMatch(/^enable_signup = true$/m);
    expect(toml).not.toMatch(/^\[auth\.external\./m);
    expect(read(project, "docs/operations/manual-setup.md")).toContain("disable Email and every other Supabase Auth provider: Clerk is the only sign-in");
    // Supabase Auth's own projects keep their signups.
    expect(read(await generate(config()), "supabase/config.toml")).toMatch(/^enable_signup = true$/m);
  });

  it("refuses the frontends without the wiring, and the capabilities keyed to Supabase Auth users, with a reason", () => {
    for (const framework of ["vue", "astro", "angular"]) {
      expect(() => parseConfigV4(config({ shape: "fullstack", frontend: { framework, language: "typescript" } }, { provider: "clerk" })))
        .toThrow(/Clerk on Supabase needs a frontend whose Clerk SDK/);
    }
    for (const capability of ["search", "realtime", "object-storage"]) {
      expect(() => parseConfigV4(config({}, { provider: "clerk" }, [capability]))).toThrow(new RegExp(`^${capability} `));
    }
    expect(() => parseConfigV4(config({}, { provider: "clerk" }, ["background-jobs", "compliance-audit"]))).not.toThrow();
    // Social sign-in belongs to Clerk; backend.auth.social would turn on Supabase Auth's providers.
    expect(() => parseConfigV4(config({}, { provider: "clerk", social: true }))).toThrow(/^Clerk includes social sign-in/);
    expect(() => parseConfigV4(config({ shape: "fullstack", frontend: { framework: "next", language: "typescript" } }, { provider: "clerk", social: true })))
      .toThrow(/^Clerk includes social sign-in/);
    expect(() => parseConfigV4(config({}, { provider: "platform", social: true }))).not.toThrow();
  });
});
