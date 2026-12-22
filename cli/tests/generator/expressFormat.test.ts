import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";

/*
 * Express ships Prettier (format, format:check) and its CI and praxiflow
 * verify run the check, so every file the templates write, and every patch
 * the capabilities apply, must already be formatted. This runs the same
 * Prettier release the template pins over generated projects.
 */

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const prettier = path.resolve(__dirname, "../../node_modules/.bin/prettier");
const rootPrettier = path.resolve(__dirname, "../../../node_modules/.bin/prettier");

const EVERY_CAPABILITY = [
  "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka",
  "feature-flags", "seed-data", "sentry", "prometheus", "opentelemetry", "elk", "synthetic-monitoring", "load-testing",
  "compliance-audit", "nginx",
];

async function generate(backend: Record<string, unknown>, extra: Record<string, unknown> = {}): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-format-"));
  roots.push(root);
  const record = parseConfigV4({ schemaVersion: 4, name: "shop", shape: "backend", packageManager: "npm", backend: { architecture: "server", stack: "express", ...backend }, ...extra });
  return generateProject({ ...record, installDependencies: false, initializeGit: false } as never, { cwd: root });
}

function unformatted(directory: string): string[] {
  const binary = [prettier, rootPrettier].find((candidate) => {
    try {
      execFileSync(candidate, ["--version"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  });
  if (!binary) throw new Error("Prettier is not installed: run npm ci at the repository root");
  try {
    execFileSync(binary, ["--list-different", "."], { cwd: directory, stdio: ["ignore", "pipe", "pipe"] });
    return [];
  } catch (error) {
    return String((error as { stdout?: Buffer }).stdout ?? "").trim().split("\n").filter(Boolean);
  }
}

describe("generated Express code is formatted as its Prettier config says", { timeout: 120_000 }, () => {
  it("pins Prettier, scripts format and format:check, and runs the check in CI", async () => {
    const project = await generate({ auth: { provider: "jwt" } });
    const manifest = JSON.parse(await readFile(path.join(project, "package.json"), "utf8"));
    expect(manifest.devDependencies.prettier).toBe("3.10.3");
    expect(manifest.scripts).toMatchObject({ format: "prettier --write .", "format:check": "prettier --check ." });
    const ci = await readFile(path.join(project, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toMatch(/- name: Format check \(Prettier\)\n {8}run: npm run format:check\n {6}- name: Lint\n/);
    expect(await readFile(path.join(project, ".prettierignore"), "utf8")).toContain(".dependency-cruiser.cjs");
  });

  it.each([
    ["JWT", { auth: { provider: "jwt" } }],
    ["every capability with JWT, social sign-in and roles, Railway and Render", {
      auth: { provider: "jwt", social: true, fineGrained: true },
      capabilities: { requested: EVERY_CAPABILITY },
      deployment: ["railway", "render", "docker"],
    }],
    ["every capability without auth", { auth: { provider: "none" }, capabilities: { requested: EVERY_CAPABILITY } }],
    ["Clerk with Redis", { auth: { provider: "clerk" }, capabilities: { requested: ["redis-cache"] } }],
    ["Supabase Auth", { auth: { provider: "supabase" } }],
  ])("%s", async (_label, backend) => {
    expect(unformatted(await generate(backend))).toEqual([]);
  });

  it("full-stack: the backend folder", async () => {
    const project = await generate(
      { auth: { provider: "jwt" }, capabilities: { requested: ["background-jobs", "realtime"] } },
      { shape: "fullstack", frontend: { framework: "next" } },
    );
    expect(unformatted(path.join(project, "backend"))).toEqual([]);
  });
});
