import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CAPABILITIES, CLOUD_PROVIDERS } from "../../src/config/capabilities";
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
    expect(folders("server.express", "express")).toEqual(["backend.express"]);
    expect(folders("server.django", "django")).toEqual(["pro.core", "pro.django"]);
    expect(folders("server.gin", "gin")).toEqual(["pro.core", "pro.gin"]);
    expect(folders("auth.jwt", "express")).toEqual(["auth.self-hosted"]);
    expect(folders("auth.jwt", "gin")).toEqual(["pro.capability.jwt-auth"]);
    expect(folders("capability.redis-cache", "express")).toEqual(["cache.redis"]);
    expect(folders("capability.background-jobs", "django")).toEqual(["pro.capability.background-jobs"]);
    expect(folders("infra.compose", "django")).toEqual(["pro.compose"]);
    expect(folders("infra.terraform.aws", "gin")).toEqual(["pro.terraform.aws"]);
    // PostgreSQL is part of the Django and Gin templates.
    expect(folders("database.postgres", "django")).toEqual([]);
    expect(Object.keys(TRANSITION)).toContain("capability.kafka");
  });

  it("lists serverless.convex, serverless.supabase and foundation.core as pending; foundation.core is skipped", () => {
    const pending = PENDING.filter((entry) => !entry.on).map((entry) => entry.module);
    expect(pending).toEqual(["serverless.convex", "serverless.supabase", "foundation.core"]);
    expect(resolveTemplate("foundation.core", "express", defaultTemplatesRoot())).toMatchObject({ kind: "skip" });
    expect(() => resolveTemplate("serverless.convex", "convex", defaultTemplatesRoot())).toThrow(NotAvailableYetError);
  });

  it("prefers a folder named exactly after a new module ID over the mapping", async () => {
    expect(resolveModules(express())).toContain("backend.express");
    const templatesRoot = await templatesWith("server.express");
    const modules = resolveModules(express(), { templatesRoot });
    expect(modules).toContain("server.express");
    expect(modules).not.toContain("backend.express");
    // The rest still comes from the mapping.
    expect(modules).toContain("auth.self-hosted");
  });

  it("composes in the 1.x order while a 1.x template serves the stack, and in the 2.0 order once the new one exists", async () => {
    const fullstack = parseConfigV4({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
      frontend: { framework: "next", deployment: ["vercel"] },
      packageManager: "npm",
    });
    expect(resolveModules(fullstack)).toEqual([
      "base.workspace", "frontend.next", "styling.tailwind-shadcn", "backend.express", "database.postgres", "deployment.vercel",
    ]);
    const templatesRoot = await templatesWith("server.express");
    expect(resolveModules(fullstack, { templatesRoot })).toEqual([
      "base.workspace", "server.express", "database.postgres", "frontend.next", "styling.tailwind-shadcn", "deployment.vercel",
    ]);
  });

  it("lets a serverless template take over once its folder exists", async () => {
    const convex = parseConfigV4({
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
      packageManager: "npm",
    });
    expect(() => resolveModules(convex)).toThrow("serverless.convex (on convex) is not available yet in this build");
    const templatesRoot = await templatesWith("serverless.convex");
    expect(resolveModules(convex, { templatesRoot })).toEqual(["serverless.convex"]);
  });

  it("does not let a 1.x folder that keeps its name take over on another backend", async () => {
    const templatesRoot = await templatesWith("database.postgres", "auth.clerk");
    const django = parseConfigV4({
      schemaVersion: 4,
      name: "payments",
      shape: "backend",
      backend: { architecture: "server", stack: "django", auth: { provider: "jwt" }, capabilities: { requested: [] } },
    });
    expect(resolveModules(django, { templatesRoot })).toEqual(["pro.core", "pro.django", "pro.capability.jwt-auth", "pro.compose"]);
  });
});
