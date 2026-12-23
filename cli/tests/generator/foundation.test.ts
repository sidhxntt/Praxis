import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfigV4, ServerBackend } from "../../src/config/v4";
import { validateConfig } from "../../src/config/schema";
import { composesFoundation, decisionReasons, generationDate, recordedDecisionDate } from "../../src/generator/foundation";
import { generateProject } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(input: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-foundation-core-"));
  roots.push(root);
  return generateProject(validateConfig({ ...input, installDependencies: false, initializeGit: false }), { cwd: root, praxisVersion: "9.9.9" });
}

describe("foundation.core wiring", () => {
  it("is composed for Express, Django and Gin: frontend-only projects keep the 1.x agent files", async () => {
    const express = await generate({
      schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    });
    expect(existsSync(path.join(express, "praxis.architecture.json"))).toBe(true);
    expect(JSON.parse(await readFile(path.join(express, "praxis.config.json"), "utf8")).modules).toContain("foundation.core");

    const django = await generate({
      schemaVersion: 4, name: "svc", shape: "backend",
      backend: { architecture: "server", stack: "django", auth: { provider: "none" }, capabilities: { requested: [] } },
    });
    expect(JSON.parse(await readFile(path.join(django, "praxis.architecture.json"), "utf8"))).toMatchObject({ stack: "django", root: "", features: [] });
    expect(existsSync(path.join(django, "docs/decisions/0001-architecture.md"))).toBe(true);
    for (const note of ["modules/README.md", "core/platform/README.md", "core/http/README.md"]) {
      expect(existsSync(path.join(django, note)), note).toBe(true);
    }
    // The import-linter contracts are a section of pyproject.toml, written from the record.
    const pyproject = await readFile(path.join(django, "pyproject.toml"), "utf8");
    expect(pyproject).toContain("[tool.importlinter]");
    expect(pyproject.match(/\[tool\.importlinter\]/g)).toHaveLength(1);
    expect(pyproject).toContain('id = "praxis-flow-views"');

    const gin = await generate({
      schemaVersion: 4, name: "svc2", shape: "backend",
      backend: { architecture: "server", stack: "gin", auth: { provider: "none" }, capabilities: { requested: [] } },
    });
    expect(JSON.parse(await readFile(path.join(gin, "praxis.architecture.json"), "utf8"))).toMatchObject({ stack: "gin", root: "", features: [] });
    expect(existsSync(path.join(gin, "docs/decisions/0001-architecture.md"))).toBe(true);
    expect(existsSync(path.join(gin, ".go-arch-lint.yml"))).toBe(true);

    const site = await generate({
      schemaVersion: 4, name: "site", shape: "frontend", packageManager: "npm",
      frontend: { framework: "vite", deployment: [] },
    });
    for (const project of [site]) {
      expect(existsSync(path.join(project, "praxis.architecture.json")), project).toBe(false);
      expect(existsSync(path.join(project, "docs/decisions/0001-architecture.md")), project).toBe(false);
      expect(await readFile(path.join(project, "AGENTS.md"), "utf8")).not.toContain("praxis.architecture.json");
    }
  });

  it("knows a module list composes it by the folder name", () => {
    expect(composesFoundation(["server.express", "foundation.core"])).toBe(true);
    expect(composesFoundation(["pro.core", "pro.django"])).toBe(false);
  });
});

describe("decision record 0001", () => {
  it("dates the record today in UTC, or at SOURCE_DATE_EPOCH for reproducible builds", () => {
    expect(generationDate(new Date("2026-12-22T23:59:59Z"), {})).toBe("2026-12-22");
    expect(generationDate(new Date("2026-12-22T12:00:00Z"), { SOURCE_DATE_EPOCH: "1767225600" })).toBe("2026-01-01");
    expect(generationDate(new Date("2026-12-22T12:00:00Z"), { SOURCE_DATE_EPOCH: "soon" })).toBe("2026-12-22");
  });

  it("keeps the date a project's record has, so doctor, diff and add compose the same file", async () => {
    const project = await generate({
      schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
    });
    expect(await recordedDecisionDate(project)).toBe(generationDate());
    expect(await recordedDecisionDate(path.join(project, "missing"))).toBeUndefined();
  });

  it("gives each choice a reason: chosen, or needed by the capability that implies it", () => {
    const config = parseConfigV4({
      schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, capabilities: { requested: ["redis-cache"] }, deployment: ["render"] },
    });
    const reasons = decisionReasons(config, config.backend as ServerBackend);
    expect(reasons.map((item) => item.choice)).toEqual([
      "Server architecture, TypeScript + Express",
      "PostgreSQL with Prisma migrations",
      "Authentication: the API's own JWTs (auth.jwt)",
      "Capability redis-cache",
      "Docker Compose for the local stack",
      "Deploy target render",
    ]);
    expect(reasons.find((item) => item.choice === "Capability redis-cache")?.reason).toContain("backend.capabilities.requested");
  });
});
