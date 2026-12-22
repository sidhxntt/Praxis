import { describe, expect, it } from "vitest";
import { describeError } from "../../src/cli/output";
import { validateConfig } from "../../src/config/schema";

const flow = {
  schemaVersion: 3,
  name: "app",
  projectType: "fullstack",
  language: "typescript",
  frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
  backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
  deployment: [],
  packageManager: "npm",
};
const pro = {
  schemaVersion: 3,
  name: "api",
  projectType: "pro-backend",
  pro: { stack: "go-gin", requestedCapabilities: [], resolvedCapabilities: [] },
};

function withValue(base: Record<string, any>, pathParts: string[], value: unknown): Record<string, unknown> {
  const copy = structuredClone(base);
  let target = copy;
  for (const part of pathParts.slice(0, -1)) target = target[part];
  target[pathParts[pathParts.length - 1]] = value;
  return copy;
}

const cases: Array<[string, Record<string, unknown>, string[]]> = [
  ["projectType", withValue(flow, ["projectType"], "mobile"), ["fullstack", "frontend", "backend", "pro-backend"]],
  ["language", withValue(flow, ["language"], "python"), ["typescript", "javascript"]],
  ["frontend.framework", withValue(flow, ["frontend", "framework"], "svelte"), ["next", "angular"]],
  ["frontend.styling", withValue(flow, ["frontend", "styling"], "bootstrap"), ["tailwind-shadcn"]],
  ["frontend.ui.mode", withValue(flow, ["frontend", "ui"], { mode: "hero" }), ["starter", "template"]],
  ["frontend.ui.style", withValue(flow, ["frontend", "ui"], { mode: "template", style: "neon" }), ["quanta", "vesper"]],
  ["backend.framework", withValue(flow, ["backend", "framework"], "fastify"), ["express"]],
  ["backend.database", withValue(flow, ["backend", "database"], "sqlite"), ["postgres", "mongo", "none"]],
  ["backend.auth", withValue(flow, ["backend", "auth"], "auth0"), ["self-hosted", "clerk", "supabase", "none"]],
  ["backend.cache", withValue(flow, ["backend", "cache"], "valkey"), ["redis", "memcached", "none"]],
  ["deployment", withValue(flow, ["deployment"], ["heroku"]), ["vercel", "netlify", "railway", "render", "docker"]],
  ["packageManager", withValue(flow, ["packageManager"], "deno"), ["npm", "pnpm", "yarn", "bun"]],
  ["unknown key", withValue(flow, ["surprise"], true), ["schemaVersion", "packageManager"]],
  ["unknown backend key", withValue(flow, ["backend", "orm"], "drizzle"), ["database", "cache"]],
  ["pro.stack", withValue(pro, ["pro", "stack"], "rust-axum"), ["python-django", "go-gin"]],
  ["pro capability", withValue(pro, ["pro", "requestedCapabilities"], ["graphql"]), ["jwt-auth", "cloud-secrets"]],
  ["pro.cloud", withValue(pro, ["pro"], { stack: "go-gin", requestedCapabilities: ["terraform"], resolvedCapabilities: ["kubernetes", "terraform", "autoscaling", "high-availability", "edge-protection", "database-resilience", "cloud-secrets"], cloud: "oracle" }), ["aws", "azure", "gcp"]],
  ["unknown pro key", withValue(pro, ["pro", "region"], "eu"), ["stack", "cloud"]],
];

describe("error codes", () => {
  it.each([
    ["Angular templates require TypeScript", "invalid_config"],
    ["vercel requires a frontend project", "invalid_config"],
    ["netlify requires a frontend project", "invalid_config"],
    ["self-hosted authentication requires a database", "invalid_config"],
    ["destination shop already exists. To regenerate into a new folder, pass --out", "destination_exists"],
    ["Nothing was generated because required tools are missing from PATH:", "missing_tools"],
    ["Operation cancelled", "cancelled"],
  ])("%s -> %s", (message, code) => {
    expect(describeError(new Error(message)).code).toBe(code);
  });
});

describe("unsupported values", () => {
  it.each(cases)("%s: the error lists the valid values, in text and as data", (_label, config, expected) => {
    let error: unknown;
    try {
      validateConfig(config);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toMatch(/Valid (values|keys): /);
    for (const value of expected) expect(message).toContain(value);
    const report = describeError(error);
    expect(report.code).toBe("invalid_value");
    expect(report.validValues).toEqual(expect.arrayContaining(expected));
  });
});

const v4 = {
  schemaVersion: 4,
  name: "app",
  shape: "fullstack",
  backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
  frontend: { framework: "next" },
  packageManager: "npm",
};

const v4Cases: Array<[string, Record<string, unknown>, string[]]> = [
  ["shape", withValue(v4, ["shape"], "mobile"), ["fullstack", "backend", "frontend"]],
  ["backend.architecture", withValue(v4, ["backend", "architecture"], "edge"), ["server", "serverless"]],
  ["backend.stack", withValue(v4, ["backend", "stack"], "rails"), ["express", "django", "gin"]],
  ["backend.database", withValue(v4, ["backend", "database"], "mongo"), ["postgres"]],
  ["backend.auth.provider", withValue(v4, ["backend", "auth", "provider"], "auth0"), ["none", "jwt", "clerk", "supabase"]],
  ["frontend.language", withValue(v4, ["frontend", "language"], "python"), ["typescript", "javascript"]],
  ["unknown backend key", withValue(v4, ["backend", "orm"], "drizzle"), ["stack", "database", "auth"]],
];

describe("unsupported values in a schema version 4 record", () => {
  it.each(v4Cases)("%s: the error lists the valid values, in text and as data", (_label, config, expected) => {
    let error: unknown;
    try {
      validateConfig(config);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/Valid (values|keys): /);
    const report = describeError(error);
    expect(report.code).toBe("invalid_value");
    expect(report.validValues).toEqual(expect.arrayContaining(expected));
  });

  it("reports a configuration this build cannot compose yet as not_available, exit code 2", () => {
    let error: unknown;
    try {
      validateConfig({ ...v4, shape: "backend", frontend: undefined, backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, capabilities: { requested: ["sentry"] } } });
    } catch (caught) {
      error = caught;
    }
    expect(describeError(error)).toMatchObject({ code: "not_available", exitCode: 2 });
    expect((error as Error).message).toContain("capability.sentry (on supabase) is not available yet in this build");
  });
});
