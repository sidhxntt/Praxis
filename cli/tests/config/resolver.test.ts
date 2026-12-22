import { describe, expect, it } from "vitest";
import { quickConfig } from "../../src/config/schema";
import { resolveModuleIds, resolveModules } from "../../src/config/resolver";
import { NotAvailableYetError, PENDING } from "../../src/config/transition";
import { parseConfigV4 } from "../../src/config/v4";

function server(stack: "express" | "django" | "gin", backend: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  return parseConfigV4({
    schemaVersion: 4,
    name: "acme",
    shape: "backend",
    backend: { architecture: "server", stack, auth: { provider: "jwt" }, ...backend },
    ...(stack === "express" ? { packageManager: "npm" } : {}),
    ...extra,
  });
}

describe("resolveModuleIds", () => {
  it("orders every family by the one rule: workspace, stack, database, auth, capabilities, infrastructure, foundation, frontend, deployment", () => {
    expect(resolveModuleIds(quickConfig("acme"))).toEqual([
      "workspace.fullstack",
      "server.express",
      "database.postgres",
      "auth.jwt",
      "infra.compose",
      "foundation.core",
      "frontend.next",
      "styling.tailwind-shadcn",
    ]);
  });

  it("names a Django backend with every capability family in canonical order", () => {
    const config = server("django", {
      auth: { provider: "jwt", social: true, fineGrained: true },
      capabilities: { requested: ["sentry", "background-jobs", "disaster-recovery"] },
      infrastructure: { kubernetes: true, terraform: "gcp" },
    });
    expect(resolveModuleIds(config)).toEqual([
      "server.django",
      "database.postgres",
      "auth.jwt",
      "auth.social",
      "auth.fine-grained",
      "capability.redis-cache",
      "capability.background-jobs",
      "capability.sentry",
      "capability.autoscaling",
      "capability.high-availability",
      "capability.edge-protection",
      "capability.database-resilience",
      "capability.disaster-recovery",
      "capability.cloud-secrets",
      "infra.compose",
      "infra.kubernetes",
      "infra.terraform.shared",
      "infra.terraform.gcp",
      "foundation.core",
    ]);
  });

  it("names a serverless backend by its platform and puts the frontend after the foundation", () => {
    const config = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "fullstack",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "clerk" }, capabilities: { requested: ["scheduled-jobs"] } },
      frontend: { framework: "vite", ui: { mode: "template", style: "ora" }, deployment: ["vercel"] },
      packageManager: "pnpm",
    });
    expect(resolveModuleIds(config)).toEqual([
      "workspace.fullstack",
      "serverless.convex",
      "auth.clerk",
      "capability.background-jobs",
      "capability.scheduled-jobs",
      "foundation.core",
      "frontend.vite",
      "styling.tailwind-shadcn",
      "ui.ora",
      "deployment.vercel",
    ]);
  });

  it("writes each deployment module once, in composition order, whichever side lists it", () => {
    const config = parseConfigV4({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" }, deployment: ["docker", "render"] },
      frontend: { framework: "next", deployment: ["docker", "netlify"] },
      packageManager: "npm",
    });
    expect(resolveModuleIds(config).filter((id) => id.startsWith("deployment."))).toEqual([
      "deployment.netlify",
      "deployment.render",
      "deployment.docker",
    ]);
  });

  it("gives a frontend-only project no backend modules", () => {
    const view = { ...quickConfig("site"), projectType: "frontend" as const, backend: undefined };
    expect(resolveModuleIds(view)).toEqual(["foundation.core", "frontend.next", "styling.tailwind-shadcn"]);
  });
});

describe("resolveModules (the template folders composed today)", () => {
  it("serves the Express quick defaults with server.express, infra.compose and foundation.core, the frontend first", () => {
    // The stack and auth.clerk wire the frontend they serve, so the frontend is
    // composed right after the workspace; the record keeps the 2.0 order.
    expect(resolveModules(quickConfig("acme"))).toEqual([
      "base.workspace",
      "frontend.next",
      "styling.tailwind-shadcn",
      "server.express",
      "auth.self-hosted",
      "infra.compose",
      "foundation.core",
    ]);
  });

  it("composes redis-cache on Express with cache.redis, after auth", () => {
    const config = quickConfig("acme");
    config.backend!.cache = "redis";
    const modules = resolveModules(config);
    expect(modules.indexOf("cache.redis")).toBe(modules.indexOf("auth.self-hosted") + 1);
  });

  it("composes the selected hero after the frontend starter modules", () => {
    const config = quickConfig("acme");
    config.frontend!.ui = { mode: "template", style: "ora" };
    expect(resolveModules(config).slice(0, 4)).toEqual(["base.workspace", "frontend.next", "styling.tailwind-shadcn", "ui.ora"]);
  });

  it("serves Pro configurations in core, stack, capability and infrastructure order, as 1.x did", () => {
    expect(resolveModules({
      schemaVersion: 2,
      name: "acme-api",
      projectType: "pro-backend",
      pro: {
        stack: "go-gin",
        requestedCapabilities: ["realtime", "terraform"],
        resolvedCapabilities: [
          "redis-cache",
          "realtime",
          "kubernetes",
          "terraform",
          "autoscaling",
          "high-availability",
          "edge-protection",
          "database-resilience",
          "cloud-secrets",
        ],
        cloud: "gcp",
      },
      installDependencies: false,
      initializeGit: false,
    })).toEqual([
      "server.gin",
      "pro.capability.redis-cache",
      "pro.capability.realtime",
      "pro.capability.autoscaling",
      "pro.capability.high-availability",
      "pro.capability.edge-protection",
      "pro.capability.database-resilience",
      "pro.capability.cloud-secrets",
      "infra.compose",
      "infra.kubernetes",
      "infra.terraform.shared",
      "infra.terraform.gcp",
      "foundation.core",
    ]);
  });

  it("refuses what this build cannot compose, naming the module and the reason", () => {
    // Every capability composes on Express now (phase 2); Supabase Auth on Django is still pending.
    expect(PENDING.some((entry) => entry.module.startsWith("capability.") && entry.on?.includes("express"))).toBe(false);
    const django = server("django", { auth: { provider: "supabase" } });
    expect(() => resolveModules(django)).toThrow(NotAvailableYetError);
    expect(() => resolveModules(django)).toThrow("auth.supabase (on django) is not available yet in this build");
    // The observability capabilities compose on Express from their own folders.
    const observed = server("express", { capabilities: { requested: ["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"] } });
    expect(resolveModules(observed)).toEqual(expect.arrayContaining([
      "pro.capability.sentry", "pro.capability.prometheus", "pro.capability.opentelemetry", "pro.capability.elk", "pro.capability.compliance-audit",
    ]));
    const convex = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" }, capabilities: { requested: ["sentry"] } },
      packageManager: "npm",
    });
    // On Convex too (phase 4).
    expect(resolveModules(convex)).toEqual(expect.arrayContaining(["serverless.convex", "pro.capability.sentry"]));
    // On Supabase the capabilities that apply compose from their pro.capability folders.
    const supabase = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, capabilities: { requested: ["sentry"] } },
      packageManager: "npm",
    });
    expect(resolveModules(supabase)).toEqual(expect.arrayContaining(["serverless.supabase", "pro.capability.sentry"]));
    try {
      resolveModules(django);
    } catch (error) {
      expect((error as NotAvailableYetError).exitCode).toBe(2);
    }
  });
});
