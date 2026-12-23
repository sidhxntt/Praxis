import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CAPABILITIES, Capability, CLOUD_PROVIDERS, serverlessCapabilities, serverlessRefusal } from "../../src/config/capabilities";
import { resolveModules } from "../../src/config/resolver";
import {
  BackendKind,
  defaultTemplatesRoot,
  NotAvailableYetError,
  PENDING,
  resolveTemplate,
  TRANSITION,
} from "../../src/config/transition";
import { parseConfigV4 } from "../../src/config/v4";
import { UI_STYLE_IDS } from "../../src/ui/catalog";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const BACKENDS: BackendKind[] = ["none", "express", "django", "gin", "convex", "supabase"];

/** The capabilities whose 1.x folders gained an Express overlay (phase 2, feat/p2-caps-observability). */
const OBSERVABILITY = ["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"];

/** Every module ID the resolver can produce. */
const MODULE_IDS = [
  "workspace.fullstack",
  "server.express",
  "server.django",
  "server.gin",
  "serverless.convex",
  "serverless.supabase",
  "database.postgres",
  "auth.jwt",
  "auth.clerk",
  "auth.supabase",
  "auth.social",
  "auth.fine-grained",
  ...CAPABILITIES.filter((id) => !["jwt-auth", "social-auth", "fine-grained-auth", "kubernetes", "terraform"].includes(id)).map((id) => `capability.${id}`),
  "infra.compose",
  "infra.kubernetes",
  "infra.terraform.shared",
  ...CLOUD_PROVIDERS.map((cloud) => `infra.terraform.${cloud}`),
  "foundation.core",
  "frontend.next",
  "frontend.vite",
  "frontend.vue",
  "frontend.astro",
  "frontend.angular",
  "styling.tailwind-shadcn",
  ...UI_STYLE_IDS.map((style) => `ui.${style}`),
  "foundation.design",
  "deployment.vercel",
  "deployment.netlify",
  "deployment.railway",
  "deployment.render",
  "deployment.docker",
];

async function templatesWith(...folders: string[]): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-templates-"));
  roots.push(root);
  for (const folder of folders) {
    await mkdir(path.join(root, folder), { recursive: true });
    await writeFile(path.join(root, folder, "manifest.json"), JSON.stringify({ id: folder }));
  }
  return root;
}

const express = () => parseConfigV4({
  schemaVersion: 4,
  name: "api",
  shape: "backend",
  backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
  packageManager: "npm",
});

describe("the transition from new module IDs to today's templates", () => {
  it("covers every module the resolver can produce, on every backend: a template, a skip, or a clear refusal", () => {
    const templatesRoot = defaultTemplatesRoot();
    const possible = (id: string, backend: BackendKind): boolean => {
      const server = backend === "express" || backend === "django" || backend === "gin";
      if (id.startsWith("server.")) return id === `server.${backend}`;
      if (id.startsWith("serverless.")) return id === `serverless.${backend}`;
      if (/^(database|infra)\./.test(id)) return server;
      // Serverless auth is the platform's or Clerk: the validator refuses jwt and supabase there.
      if ((id === "auth.jwt" || id === "auth.supabase") && !server) return false;
      // Railway and Render host server backends; a platform deploys a serverless one.
      if ((id === "deployment.railway" || id === "deployment.render") && (backend === "convex" || backend === "supabase")) return false;
      // A capability that does not apply on a platform is refused by the validator first.
      if (id.startsWith("capability.") && (backend === "convex" || backend === "supabase")) {
        return !serverlessRefusal(id.slice("capability.".length) as Capability, backend);
      }
      if (/^(workspace|auth|capability)\./.test(id)) return backend !== "none";
      return true;
    };
    for (const backend of BACKENDS) {
      for (const id of MODULE_IDS.filter((item) => possible(item, backend))) {
        let resolution;
        try {
          resolution = resolveTemplate(id, backend, templatesRoot);
        } catch (error) {
          expect(error, `${id} on ${backend}`).toBeInstanceOf(NotAvailableYetError);
          expect((error as Error).message).toContain("is not available yet in this build");
          continue;
        }
        if (resolution.kind === "folders") {
          for (const folder of resolution.folders) {
            expect(existsSync(path.join(templatesRoot, folder, "manifest.json")), `${id} on ${backend} -> ${folder}`).toBe(true);
          }
        }
      }
    }
  });

  it("maps the renamed modules to the folders that serve them today", () => {
    const root = defaultTemplatesRoot();
    const folders = (id: string, backend: BackendKind) => {
      const resolution = resolveTemplate(id, backend, root);
      return resolution.kind === "folders" ? resolution.folders : [];
    };
    expect(folders("workspace.fullstack", "express")).toEqual(["base.workspace"]);
    expect(folders("server.express", "express")).toEqual(["server.express"]);
    // server.django and server.gin have their own folders (phase 3) and take over from pro.core + pro.django / pro.gin.
    expect(resolveTemplate("server.django", "django", root)).toEqual({ kind: "folders", folders: ["server.django"], via: "own" });
    expect(TRANSITION["server.django"]).toBeUndefined();
    expect(folders("server.gin", "gin")).toEqual(["server.gin"]);
    expect(TRANSITION["server.gin"]).toBeUndefined();
    expect(folders("auth.jwt", "express")).toEqual(["auth.self-hosted"]);
    expect(folders("auth.jwt", "gin")).toEqual(["pro.capability.jwt-auth"]);
    expect(folders("capability.redis-cache", "express")).toEqual(["cache.redis"]);
    expect(folders("capability.background-jobs", "django")).toEqual(["pro.capability.background-jobs"]);
    // The language-neutral infrastructure templates (spec 7.4) serve every server stack.
    for (const backend of ["express", "django", "gin"] as const) {
      expect(folders("infra.compose", backend)).toEqual(["infra.compose"]);
      expect(folders("infra.kubernetes", backend)).toEqual(["infra.kubernetes"]);
      expect(folders("infra.terraform.shared", backend)).toEqual(["infra.terraform.shared"]);
      expect(folders("infra.terraform.aws", backend)).toEqual(["infra.terraform.aws"]);
    }
    // Capabilities realised only in those templates compose nothing of their own on Express.
    expect(folders("capability.autoscaling", "express")).toEqual([]);
    expect(folders("capability.disaster-recovery", "express")).toEqual([]);
    expect(folders("capability.autoscaling", "gin")).toEqual(["pro.capability.autoscaling"]);
    // The integration capabilities are served on Express by the same folder as on Django and Gin,
    // whose Express entries select stack "express"; the folder keeps its name, so Django and Gin
    // output (their AGENTS.md lists the folders) does not change.
    for (const capability of ["object-storage", "search", "realtime", "kafka", "feature-flags"]) {
      for (const backend of ["express", "django", "gin"] as const) {
        expect(resolveTemplate(`capability.${capability}`, backend, root), `${capability} on ${backend}`)
          .toEqual({ kind: "folders", folders: [`pro.capability.${capability}`], via: "transition" });
      }
    }
    // A capability with an Express overlay is served by its own 1.x folder on all three stacks.
    for (const backend of ["express", "django", "gin"] as const) {
      for (const capability of OBSERVABILITY) expect(folders(`capability.${capability}`, backend)).toEqual([`pro.capability.${capability}`]);
    }
    // What this build cannot compose is refused: Supabase Auth on Django, say.
    expect(() => resolveTemplate("auth.supabase", "django", root)).toThrow(NotAvailableYetError);
    // PostgreSQL is part of the server stack templates: Prisma in server.express.
    expect(folders("database.postgres", "django")).toEqual([]);
    expect(folders("database.postgres", "express")).toEqual([]);
    expect(folders("foundation.core", "express")).toEqual(["foundation.core"]);
    expect(Object.keys(TRANSITION)).toContain("capability.kafka");
  });

  it("has no module pending on every backend, and skips foundation.core on frontend-only projects", () => {
    expect(PENDING.filter((entry) => !entry.on).map((entry) => entry.module)).toEqual([]);
    for (const backend of ["none"] as const) {
      expect(resolveTemplate("foundation.core", backend, defaultTemplatesRoot()), backend).toMatchObject({ kind: "skip" });
    }
    for (const backend of ["express", "django", "gin", "convex", "supabase"] as const) {
      expect(resolveTemplate("foundation.core", backend, defaultTemplatesRoot()), backend).toEqual({ kind: "folders", folders: ["foundation.core"], via: "own" });
    }
  });

  it("serves Convex and Supabase from their own templates, with the workspace inside them", () => {
    const root = defaultTemplatesRoot();
    for (const platform of ["convex", "supabase"] as const) {
      expect(resolveTemplate(`serverless.${platform}`, platform, root)).toEqual({ kind: "folders", folders: [`serverless.${platform}`], via: "own" });
      // The serverless template writes the full-stack root (package.json, README, CI) itself.
      expect(resolveTemplate("workspace.fullstack", platform, root)).toEqual({ kind: "folders", folders: [], via: "transition" });
      for (const target of ["vercel", "netlify"]) {
        expect(resolveTemplate(`deployment.${target}`, platform, root)).toEqual({ kind: "folders", folders: [`deployment.${target}`], via: "transition" });
      }
    }
  });

  it("refuses, with a reason, what Convex and Supabase cannot compose yet", () => {
    const root = defaultTemplatesRoot();
    const pending = {
      convex: ["deployment.docker"],
      supabase: ["capability.kafka", "capability.redis-cache", "deployment.docker"],
    };
    for (const platform of ["convex", "supabase"] as const) {
      for (const id of pending[platform]) {
        expect(() => resolveTemplate(id, platform, root), `${id} on ${platform}`).toThrow(NotAvailableYetError);
        expect(() => resolveTemplate(id, platform, root)).toThrow(new RegExp(`^${id.replace(".", "\\.")} \\(on ${platform}\\) is not available yet in this build: .+\\.$`));
      }
    }
  });

  it("serves Clerk, social sign-in, fine-grained auth and the capabilities that apply on Supabase from their folders", () => {
    const root = defaultTemplatesRoot();
    expect(resolveTemplate("auth.clerk", "supabase", root)).toEqual({ kind: "folders", folders: ["auth.clerk"], via: "transition" });
    for (const [id, folder] of [["auth.social", "pro.capability.social-auth"], ["auth.fine-grained", "pro.capability.fine-grained-auth"], ["capability.compliance-audit", "pro.capability.compliance-audit"], ["capability.search", "pro.capability.search"]]) {
      expect(resolveTemplate(id, "supabase", root)).toEqual({ kind: "folders", folders: [folder], via: "transition" });
    }
  });

  it("composes Clerk, social sign-in, fine-grained permissions and every applicable capability on Convex from the shared folders", () => {
    const root = defaultTemplatesRoot();
    expect(resolveTemplate("auth.clerk", "convex", root)).toEqual({ kind: "folders", folders: ["auth.clerk"], via: "transition" });
    expect(resolveTemplate("auth.social", "convex", root)).toEqual({ kind: "folders", folders: ["pro.capability.social-auth"], via: "transition" });
    expect(resolveTemplate("auth.fine-grained", "convex", root)).toEqual({ kind: "folders", folders: ["pro.capability.fine-grained-auth"], via: "transition" });
    for (const capability of serverlessCapabilities("convex").filter((id) => !["social-auth", "fine-grained-auth"].includes(id))) {
      expect(resolveTemplate(`capability.${capability}`, "convex", root), capability)
        .toEqual({ kind: "folders", folders: [`pro.capability.${capability}`], via: "transition" });
    }
    // What does not apply on Convex has no Convex row: the validator refuses it first.
    expect(() => resolveTemplate("capability.prometheus", "convex", root)).toThrow(/no template/);
  });

  it("lets a PENDING entry that names a module beat that module's own folder on its backends", async () => {
    // foundation.core has a folder (it serves every backend), yet frontend-only projects keep the 1.x agent files.
    const templatesRoot = await templatesWith("foundation.core");
    expect(resolveTemplate("foundation.core", "express", templatesRoot)).toEqual({ kind: "folders", folders: ["foundation.core"], via: "own" });
    expect(resolveTemplate("foundation.core", "none", templatesRoot)).toMatchObject({ kind: "skip" });
    // An entry naming the module beats the module's own folder, so a folder cannot take over
    // before its slice deletes the line; redis-cache has none, so its own folder would.
    const withFolders = await templatesWith("capability.redis-cache", "capability.sentry", "auth.supabase");
    expect(resolveTemplate("capability.redis-cache", "express", withFolders)).toMatchObject({ via: "own" });
    expect(() => resolveTemplate("auth.supabase", "django", withFolders)).toThrow(NotAvailableYetError);
    // A family entry (capability.* on Convex) does not beat an own folder.
    expect(resolveTemplate("capability.sentry", "convex", withFolders)).toMatchObject({ via: "own" });
  });

  it("has no capability pending on Express: phase 2 brought every one there", () => {
    expect(PENDING.filter((entry) => entry.on?.includes("express") && entry.module.startsWith("capability."))).toEqual([]);
    expect(PENDING.some((entry) => entry.module === "capability.*" && entry.on?.includes("express"))).toBe(false);
    expect(resolveTemplate("capability.redis-cache", "express", defaultTemplatesRoot())).toEqual({ kind: "folders", folders: ["cache.redis"], via: "transition" });
    for (const capability of CAPABILITIES.filter((id) => !["jwt-auth", "social-auth", "fine-grained-auth", "redis-cache", "kubernetes", "terraform"].includes(id))) {
      const infrastructureOnly = ["autoscaling", "high-availability", "cloud-secrets", "edge-protection", "database-resilience", "disaster-recovery"].includes(capability);
      expect(resolveTemplate(`capability.${capability}`, "express", defaultTemplatesRoot()), capability)
        .toEqual({ kind: "folders", folders: infrastructureOnly ? [] : [`pro.capability.${capability}`], via: "transition" });
    }
  });

  it("serves social sign-in and fine-grained permissions on Express from the folders Django and Gin use", () => {
    const root = defaultTemplatesRoot();
    expect(PENDING.some((entry) => /^auth\.(social|fine-grained)$/.test(entry.module) && entry.on?.includes("express"))).toBe(false);
    for (const backend of ["express", "django", "gin"] as const) {
      expect(resolveTemplate("auth.social", backend, root)).toEqual({ kind: "folders", folders: ["pro.capability.social-auth"], via: "transition" });
      expect(resolveTemplate("auth.fine-grained", backend, root)).toEqual({ kind: "folders", folders: ["pro.capability.fine-grained-auth"], via: "transition" });
    }
  });

  it("prefers a folder named exactly after a new module ID over the mapping", async () => {
    expect(resolveModules(express())).toEqual(["server.express", "auth.self-hosted", "infra.compose", "foundation.core"]);
    // server.express, infra.compose and foundation.core are their own folders; auth.jwt keeps auth.self-hosted.
    const templatesRoot = await templatesWith("server.express", "auth.jwt", "infra.compose", "foundation.core");
    expect(resolveModules(express(), { templatesRoot })).toEqual(["server.express", "auth.jwt", "infra.compose", "foundation.core"]);
  });

  it("does not let a staged template take over", async () => {
    const templatesRoot = await templatesWith("server.express");
    await writeFile(path.join(templatesRoot, "server.express", "manifest.json"), JSON.stringify({ id: "server.express", status: "staged" }));
    expect(() => resolveModules(express(), { templatesRoot })).toThrow(/no template for module server.express/);
  });

  it("composes the frontend right after the workspace, before the stack that wires it", async () => {
    const fullstack = parseConfigV4({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
      frontend: { framework: "next", deployment: ["vercel"] },
      packageManager: "npm",
    });
    expect(resolveModules(fullstack)).toEqual([
      "base.workspace", "frontend.next", "styling.tailwind-shadcn", "server.express", "infra.compose", "foundation.core",
      "foundation.design", "deployment.vercel",
    ]);
  });

  it("composes a serverless backend from its template, the frontend first, foundation.core after it", () => {
    const convex = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
      packageManager: "npm",
    });
    expect(resolveModules(convex)).toEqual(["serverless.convex", "foundation.core"]);
    const supabase = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "fullstack",
      backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
      frontend: { framework: "vue", deployment: ["netlify"] },
      packageManager: "pnpm",
    });
    expect(resolveModules(supabase)).toEqual([
      "frontend.vue", "styling.tailwind-shadcn", "serverless.supabase", "foundation.core", "foundation.design", "deployment.netlify",
    ]);
  });

  it("does not let a 1.x folder that keeps its name take over on another backend", async () => {
    const templatesRoot = await templatesWith("database.postgres", "auth.clerk", "infra.compose", "server.gin", "foundation.core");
    const gin = parseConfigV4({
      schemaVersion: 4,
      name: "payments",
      shape: "backend",
      backend: { architecture: "server", stack: "gin", auth: { provider: "jwt" }, capabilities: { requested: [] } },
    });
    expect(resolveModules(gin, { templatesRoot })).toEqual(["server.gin", "pro.capability.jwt-auth", "infra.compose", "foundation.core"]);
  });
});
