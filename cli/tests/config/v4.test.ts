import { describe, expect, it } from "vitest";
import { HERO_FRAMEWORK_ORDER, supportsUiTemplate, UI_STYLE_IDS } from "../../src/ui/catalog";
import { UnsupportedValueError } from "../../src/config/suggest";
import { parseConfigV4 } from "../../src/config/v4";
import { validateConfig } from "../../src/config/schema";

type Raw = Record<string, unknown>;

function record(overrides: Raw = {}): Raw {
  return {
    schemaVersion: 4,
    name: "shop",
    shape: "fullstack",
    backend: {
      architecture: "server",
      stack: "express",
      database: "postgres",
      auth: { provider: "jwt", social: false, fineGrained: false },
      capabilities: { requested: [] },
      infrastructure: { kubernetes: false, terraform: null },
      deployment: [],
    },
    frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: [] },
    packageManager: "npm",
    ...overrides,
  };
}

function django(backend: Raw = {}): Raw {
  return {
    schemaVersion: 4,
    name: "payments",
    shape: "backend",
    backend: { architecture: "server", stack: "django", auth: { provider: "jwt" }, ...backend },
  };
}

function serverless(platform: "convex" | "supabase", backend: Raw = {}): Raw {
  return {
    schemaVersion: 4,
    name: "notes",
    shape: "backend",
    backend: { architecture: "serverless", platform, auth: { provider: "platform" }, ...backend },
    packageManager: "npm",
  };
}

function errorOf(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected an error");
}

describe("schema version 4", () => {
  it("parses a complete record into canonical form, computing resolved capabilities", () => {
    const parsed = parseConfigV4(record());
    expect(parsed.backend).toEqual({
      architecture: "server",
      stack: "express",
      database: "postgres",
      auth: { provider: "jwt", social: false, fineGrained: false },
      capabilities: { requested: [], resolved: ["jwt-auth"] },
      infrastructure: { kubernetes: false, terraform: null },
      deployment: [],
    });
    expect(Object.keys(parsed)).toEqual(["schemaVersion", "name", "shape", "backend", "frontend", "packageManager"]);
  });

  it("fills defaults, so a short record means the same as the long one", () => {
    const short = parseConfigV4({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
      frontend: { framework: "next" },
      packageManager: "npm",
    });
    expect(short).toEqual(parseConfigV4(record()));
  });

  it("writes lists in catalog order whatever order they were given in", () => {
    const parsed = parseConfigV4(django({
      capabilities: { requested: ["sentry", "redis-cache"] },
      deployment: [],
    }));
    expect(parsed.backend!.capabilities.requested).toEqual(["redis-cache", "sentry"]);
    const deployments = parseConfigV4(record({
      frontend: { framework: "next", deployment: ["docker", "vercel"] },
    }));
    expect(deployments.frontend!.deployment).toEqual(["vercel", "docker"]);
  });

  it("is a discriminated union on backend.architecture", () => {
    expect(errorOf(() => parseConfigV4(record({ backend: { architecture: "lambda" } }))).message)
      .toContain('backend.architecture must be server or serverless: "lambda"');
    expect(errorOf(() => parseConfigV4(serverless("convex", { stack: "express" }))).message)
      .toContain('unknown backend configuration key "stack"');
    expect(errorOf(() => parseConfigV4(django({ platform: "convex" }))).message)
      .toContain('unknown backend configuration key "platform"');
  });

  it("names the valid values and the nearest one for a wrong value", () => {
    const error = errorOf(() => parseConfigV4(django({ stack: "djano" })));
    expect(error).toBeInstanceOf(UnsupportedValueError);
    expect(error.message).toBe('backend.stack is unsupported: "djano". Did you mean "django"? Valid values: express, django, gin');
    const key = errorOf(() => parseConfigV4(record({ shapes: "fullstack" })));
    expect(key.message).toContain('unknown configuration key "shapes". Did you mean "shape"?');
  });

  it("refuses MongoDB with the reason and the document-style alternative (F2)", () => {
    const error = errorOf(() => parseConfigV4(django({ database: "mongo" })));
    expect(error.message).toContain("PostgreSQL is the only server database");
    expect(error.message).toContain("serverless Convex backend");
  });

  it("checks that the shape and the sections agree", () => {
    expect(() => parseConfigV4(record({ shape: "backend" }))).toThrow("frontend configuration is not allowed in a backend project");
    expect(() => parseConfigV4(record({ shape: "frontend" }))).toThrow("backend configuration is not allowed in a frontend project");
    expect(() => parseConfigV4(record({ frontend: undefined }))).toThrow("frontend configuration is required for a fullstack project");
  });

  it("refuses hosting targets on the side that cannot use them (Netlify and Vercel need a frontend)", () => {
    const backendOnly = { ...record({ shape: "backend", frontend: undefined }) };
    (backendOnly.backend as Raw).deployment = ["netlify"];
    expect(() => parseConfigV4(backendOnly)).toThrow("netlify requires a frontend project");
    const misplaced = record();
    (misplaced.backend as Raw).deployment = ["vercel"];
    expect(() => parseConfigV4(misplaced)).toThrow("vercel hosts a frontend: list it in frontend.deployment");
    expect(() => parseConfigV4(record({ shape: "frontend", backend: undefined, frontend: { framework: "vite", deployment: ["railway"] } })))
      .toThrow("railway requires a backend project");
  });

  it("requires a cloud for Terraform, chosen or implied", () => {
    const error = errorOf(() => parseConfigV4(django({ capabilities: { requested: ["edge-protection"] } })));
    expect(error.message).toContain("edge-protection needs Terraform, which needs a cloud");
    expect((error as UnsupportedValueError).validValues).toEqual(["aws", "azure", "gcp"]);
    const parsed = parseConfigV4(django({ capabilities: { requested: ["edge-protection"] }, infrastructure: { terraform: "aws" } }));
    expect(parsed.backend!.capabilities.resolved).toContain("terraform");
    expect(parsed.backend!.capabilities.resolved).toContain("kubernetes");
  });

  it("chooses the authentication and infrastructure capabilities through their own questions", () => {
    expect(() => parseConfigV4(django({ capabilities: { requested: ["jwt-auth"] } })))
      .toThrow('jwt-auth is chosen through the authentication question, not backend.capabilities.requested: set backend.auth.provider to "jwt"');
    expect(() => parseConfigV4(django({ capabilities: { requested: ["kubernetes"] } })))
      .toThrow("set backend.infrastructure.kubernetes to true");
    expect(() => parseConfigV4(django({ auth: { provider: "clerk", fineGrained: true } })))
      .toThrow('fine-grained permissions build on the built-in JWT accounts: set backend.auth.provider to "jwt"');
    expect(() => parseConfigV4(django({ auth: { provider: "clerk", social: true } })))
      .toThrow("Clerk includes social sign-in");
    const parsed = parseConfigV4(django({ auth: { provider: "jwt", social: true, fineGrained: true } }));
    expect(parsed.backend!.capabilities.resolved).toEqual(["jwt-auth", "social-auth", "fine-grained-auth"]);
  });

  it("recomputes resolved capabilities and refuses a record that disagrees", () => {
    expect(() => parseConfigV4(django({ capabilities: { requested: ["background-jobs"], resolved: ["background-jobs"] } })))
      .toThrow('expected resolved: ["jwt-auth","redis-cache","background-jobs"]');
    expect(() => parseConfigV4(django({ capabilities: { requested: ["background-jobs"], resolved: ["jwt-auth", "redis-cache", "background-jobs"] } })))
      .not.toThrow();
  });

  it("refuses a capability that does not apply to a serverless platform, with a one-line reason (spec 6.4)", () => {
    expect(() => parseConfigV4(serverless("convex", { capabilities: { requested: ["kafka"] } })))
      .toThrow("kafka is platform-managed on a serverless backend, so Praxis does not offer it there");
    expect(() => parseConfigV4(serverless("convex", { capabilities: { requested: ["compliance-audit"] } })))
      .toThrow("compliance-audit is platform-managed on a serverless backend");
    expect(() => parseConfigV4(serverless("supabase", { capabilities: { requested: ["compliance-audit"] } }))).not.toThrow();
    // An implication the platform provides itself is not added: jobs need no Redis on Convex.
    const parsed = parseConfigV4(serverless("convex", { capabilities: { requested: ["email-tasks", "realtime", "synthetic-monitoring"] } }));
    expect(parsed.backend!.capabilities.resolved).toEqual(["background-jobs", "email-tasks", "realtime", "synthetic-monitoring"]);
  });

  it("refuses server-only answers on a serverless backend and the reverse", () => {
    expect(() => parseConfigV4(serverless("convex", { auth: { provider: "jwt" } }))).toThrow("backend.auth.provider is unsupported");
    expect(() => parseConfigV4(django({ auth: { provider: "platform" } }))).toThrow("backend.auth.provider is unsupported");
    expect(() => parseConfigV4(serverless("convex", { environments: ["dev"] }))).toThrow("backend.environments must include prod");
    expect(parseConfigV4(serverless("supabase", { environments: ["preview", "prod", "dev"] })).backend)
      .toMatchObject({ environments: ["dev", "prod", "preview"] });
  });

  it("asks for a package manager exactly when the project has Node parts", () => {
    expect(() => parseConfigV4(record({ packageManager: undefined }))).toThrow("packageManager is required for the Node parts of this project");
    expect(() => parseConfigV4({ ...django(), packageManager: "npm" }))
      .toThrow("packageManager applies to Node parts, and a django backend on its own has none");
    expect(() => parseConfigV4(django())).not.toThrow();
    expect(() => parseConfigV4(serverless("convex", {}))).not.toThrow();
    expect(() => parseConfigV4(record({ packageManager: "yarn", packageManagerVersion: "4.1.0" }))).toThrow("is not Yarn 1");
  });

  it("checks frontend rules: Angular is TypeScript, a hero ships only for its own frameworks", () => {
    expect(() => parseConfigV4(record({ frontend: { framework: "angular", language: "javascript" } })))
      .toThrow("Angular templates require TypeScript");
    for (const style of UI_STYLE_IDS) {
      for (const framework of HERO_FRAMEWORK_ORDER) {
        const parse = () => parseConfigV4(record({ frontend: { framework, ui: { mode: "template", style } } }));
        if (supportsUiTemplate(style, framework)) expect(parse, `${style} on ${framework}`).not.toThrow();
        else expect(parse, `${style} on ${framework}`).toThrow(`UI template "${style}" ships for `);
      }
    }
    expect(errorOf(() => parseConfigV4(record({ frontend: { framework: "next", ui: { mode: "template", style: "apple" } } }))).message)
      .toContain('"apple" was one of the 40 styles removed in schemaVersion 3. The nearest hero is "slate"');
  });

  it("checks the project name for every place it is written", () => {
    expect(() => parseConfigV4(record({ name: "My_Shop" }))).toThrow("the npm package name: it must be lowercase");
    expect(() => parseConfigV4({ ...django(), name: "pay.ments" })).toThrow("Docker Compose project name");
  });

  it("refuses a record from a newer Praxis", () => {
    expect(() => parseConfigV4(record({ schemaVersion: 5 }))).toThrow("written by a newer Praxis");
  });

  it("is what validateConfig reads; it returns the engine view", () => {
    const view = validateConfig(record({ praxisVersion: "2.0.0" }));
    expect(view).toMatchObject({
      schemaVersion: 3,
      projectType: "fullstack",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
      praxisVersion: "2.0.0",
    });
    expect(validateConfig(django({ infrastructure: { kubernetes: true } }))).toMatchObject({
      projectType: "pro-backend",
      pro: { stack: "python-django", requestedCapabilities: ["jwt-auth", "kubernetes"], resolvedCapabilities: ["jwt-auth", "kubernetes"] },
    });
  });
});
