import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PraxisConfig, validateConfig } from "../../src/config/schema";
import { resolveProCapabilities, ProCapability } from "../../src/config/pro";
import { generateProject } from "../../src/generator/generate";

export const VERSION = "9.9.9";

const roots: string[] = [];

export async function scratch(prefix = "praxis-lifecycle-"): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

export async function cleanupScratch(): Promise<void> {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}

export function flowConfig(overrides: Partial<Record<string, unknown>> = {}): PraxisConfig {
  return validateConfig({
    schemaVersion: 3,
    name: "app",
    projectType: "backend",
    language: "typescript",
    backend: { framework: "express", database: "none", auth: "none", cache: "none" },
    deployment: [],
    packageManager: "npm",
    ...overrides,
  });
}

export function proConfig(
  stack: "python-django" | "go-gin",
  requested: ProCapability[],
  cloud?: "aws" | "azure" | "gcp",
): PraxisConfig {
  return validateConfig({
    schemaVersion: 3,
    name: "service",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested),
      ...(cloud ? { cloud } : {}),
    },
  });
}

/** Generates a project without install or git, as the given Praxis version. */
export async function generate(config: PraxisConfig, root?: string): Promise<string> {
  const cwd = root ?? await scratch();
  return generateProject(
    { ...config, installDependencies: false, initializeGit: false },
    { cwd, praxisVersion: VERSION },
  );
}
