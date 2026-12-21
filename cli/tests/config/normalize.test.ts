import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyAnswers } from "../../src/cli/answers";
import { readConfigFile } from "../../src/config/load";
import { normalizeConfig, NOTICES } from "../../src/config/normalize";
import { ProCapability, resolveProCapabilities } from "../../src/config/pro";
import { toConfigRecord } from "../../src/config/record";
import { validateConfig } from "../../src/config/schema";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function flow(overrides: Record<string, unknown> = {}, backend: Record<string, unknown> = {}) {
  return {
    schemaVersion: 3,
    name: "shop",
    projectType: "fullstack",
    language: "typescript",
    frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none", ...backend },
    deployment: [],
    packageManager: "npm",
    ...overrides,
  };
}

function pro(requestedCapabilities: string[], extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 2,
    name: "payments",
    projectType: "pro-backend",
    pro: {
      stack: "python-django",
      requestedCapabilities,
      resolvedCapabilities: resolveProCapabilities(requestedCapabilities as ProCapability[]),
      ...extra,
    },
  };
}

describe("normalising schema versions 1 to 3 to version 4 (spec section 14)", () => {
  it("maps projectType to shape with an Express server backend, self-hosted auth to jwt", () => {
    const { config, notices } = normalizeConfig(flow());
    expect(notices).toEqual([]);
    expect(config).toEqual({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: {
        architecture: "server",
        stack: "express",
        database: "postgres",
        auth: { provider: "jwt", social: false, fineGrained: false },
        capabilities: { requested: [], resolved: ["jwt-auth"] },
        infrastructure: { kubernetes: false, terraform: null },
        deployment: [],
      },
      frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: [] },
      packageManager: "npm",
    });
  });

  it("keeps clerk, supabase and none as the auth provider", () => {
    for (const auth of ["clerk", "supabase", "none"]) {
      expect(normalizeConfig(flow({}, { auth })).config.backend).toMatchObject({ auth: { provider: auth } });
    }
  });

  it("turns cache redis into the redis-cache capability", () => {
    const { config, notices } = normalizeConfig(flow({}, { cache: "redis" }));
    expect(config.backend!.capabilities.requested).toEqual(["redis-cache"]);
    expect(notices).toEqual([]);
  });

  it("turns cache memcached into redis-cache, with a notice (F3)", () => {
    const { config, notices } = normalizeConfig(flow({}, { cache: "memcached" }));
    expect(config.backend!.capabilities.requested).toEqual(["redis-cache"]);
    expect(notices).toEqual([NOTICES.memcached]);
  });

  it("turns database mongo into postgres, with a notice that names Convex (F2)", () => {
    const { config, notices } = normalizeConfig(flow({}, { database: "mongo" }));
    expect(config.backend).toMatchObject({ database: "postgres" });
    expect(notices).toEqual([NOTICES.mongo]);
    expect(notices[0]).toContain("Convex");
  });

  it("gives a database-less backend PostgreSQL, with a notice", () => {
    const { config, notices } = normalizeConfig(flow({}, { database: "none", auth: "none" }));
    expect(config.backend).toMatchObject({ database: "postgres" });
    expect(notices).toEqual([NOTICES.noDatabase]);
  });

  it("generates a JavaScript backend in TypeScript and keeps a JavaScript frontend (F1)", () => {
    const fullstack = normalizeConfig(flow({ language: "javascript" }));
    expect(fullstack.config.frontend!.language).toBe("javascript");
    expect(fullstack.notices).toEqual([NOTICES.javascriptBackendWithFrontend]);
    const backend = normalizeConfig(flow({ projectType: "backend", language: "javascript", frontend: undefined }));
    expect(backend.notices).toEqual([NOTICES.javascriptBackend]);
    // The engine view: the frontend's language; the composer makes the backend TypeScript.
    expect(validateConfig(flow({ projectType: "backend", language: "javascript", frontend: undefined }))).toMatchObject({ language: "typescript" });
    // A JavaScript frontend without a backend gets no notice.
    expect(normalizeConfig(flow({ projectType: "frontend", language: "javascript", backend: undefined })).notices).toEqual([]);
  });

  it("splits deployment by target type: vercel and netlify to the frontend, railway and render to the backend, docker to both", () => {
    const { config } = normalizeConfig(flow({ deployment: ["docker", "render", "vercel"] }));
    expect(config.frontend!.deployment).toEqual(["vercel", "docker"]);
    expect(config.backend).toMatchObject({ deployment: ["render", "docker"] });
    const frontendOnly = normalizeConfig(flow({ projectType: "frontend", backend: undefined, deployment: ["netlify", "docker"] }));
    expect(frontendOnly.config.frontend!.deployment).toEqual(["netlify", "docker"]);
    expect(() => normalizeConfig(flow({ projectType: "backend", frontend: undefined, deployment: ["vercel"] })))
      .toThrow("vercel requires a frontend project");
  });

  it("maps pro-backend to a server stack, the auth capabilities to the auth answer and Kubernetes and Terraform to infrastructure", () => {
    const { config } = normalizeConfig(pro(
      ["jwt-auth", "social-auth", "fine-grained-auth", "background-jobs", "kubernetes", "terraform"],
      { stack: "go-gin", cloud: "azure" },
    ));
    expect(config.shape).toBe("backend");
    expect(config.backend).toMatchObject({
      architecture: "server",
      stack: "gin",
      database: "postgres",
      auth: { provider: "jwt", social: true, fineGrained: true },
      capabilities: { requested: ["background-jobs"] },
      infrastructure: { kubernetes: true, terraform: "azure" },
      deployment: [],
    });
    expect(config).not.toHaveProperty("packageManager");
  });

  it("keeps an implied Kubernetes out of the infrastructure answer, as 1.x kept it out of the requested list", () => {
    const { config } = normalizeConfig(pro(["autoscaling"]));
    expect(config.backend).toMatchObject({ infrastructure: { kubernetes: false, terraform: null } });
    expect(config.backend!.capabilities.resolved).toEqual(["kubernetes", "autoscaling"]);
    // And the engine view gives 1.x Pro its requested list back.
    expect(validateConfig(pro(["autoscaling"]))).toMatchObject({
      pro: { requestedCapabilities: ["autoscaling"], resolvedCapabilities: ["kubernetes", "autoscaling"] },
    });
  });

  it("recomputes the resolved capabilities and does not trust them", () => {
    expect(() => validateConfig(pro(["background-jobs"], { resolvedCapabilities: ["background-jobs"] })))
      .toThrow("resolved Pro capabilities do not match requested capabilities");
  });

  it("reads schema version 1 records that predate the cache and UI questions", () => {
    const { config } = normalizeConfig({
      schemaVersion: 1,
      name: "shop",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "vite", styling: "tailwind-shadcn" },
      backend: { framework: "express", database: "postgres", auth: "none" },
      deployment: [],
      packageManager: "pnpm",
    });
    expect(config.frontend!.ui).toEqual({ mode: "starter" });
    expect(config.backend!.capabilities.requested).toEqual([]);
  });

  it("always writes version 4, whatever version was read", () => {
    for (const input of [flow({ schemaVersion: 1 }), flow(), pro([], { resolvedCapabilities: [] })]) {
      const record = toConfigRecord(validateConfig(input), "2.0.0");
      expect(record.schemaVersion).toBe(4);
      expect(record).toHaveProperty("shape");
      expect(record).not.toHaveProperty("projectType");
      expect(record).not.toHaveProperty("pro");
      // And the record reads back as the same configuration.
      const { $schema: _schema, modules: _modules, ...readBack } = validateConfig(record) as unknown as Record<string, unknown>;
      expect(readBack).toEqual(validateConfig({ ...input, praxisVersion: "2.0.0" }));
    }
  });

  it("reports the notices when a configuration file is read", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-normalize-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    await writeFile(file, JSON.stringify(flow({ language: "javascript" }, { database: "mongo", cache: "memcached" })));
    const loaded = await readConfigFile(file, "2.0.0");
    expect(loaded.notes).toEqual([NOTICES.javascriptBackendWithFrontend, NOTICES.mongo, NOTICES.memcached]);
    expect(loaded.configV4.backend).toMatchObject({ database: "postgres", capabilities: { requested: ["redis-cache"] } });
    expect(loaded.config).toMatchObject({ backend: { database: "postgres", cache: "redis" } });
    // Answer flags laid over the file (as --config with flags does) keep the file's notices.
    const flagged = await readConfigFile(file, "2.0.0", { prepare: (raw) => applyAnswers({ framework: "vue" }, raw) });
    expect(flagged.notes).toEqual([NOTICES.javascriptBackendWithFrontend, NOTICES.mongo, NOTICES.memcached]);
    expect(flagged.config).toMatchObject({ frontend: { framework: "vue" }, backend: { cache: "redis" } });
  });
});
