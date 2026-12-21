import { existsSync } from "node:fs";
import path from "node:path";
import { EnvironmentError } from "../cli/exitCodes";
import type { ToolRequirement } from "./types";
import type { PackageManager, VerifyProject } from "./project";

/**
 * The tools verify's steps run, and how to tell whether each is available.
 * Every requirement of the steps that will run is checked before the first
 * one starts, so a missing tool stops verify with exit code 3 and nothing
 * half-done.
 */

const INSTALL: Readonly<Record<string, string>> = {
  docker: "https://docs.docker.com/get-docker/ (Docker Desktop, or Docker Engine with the Compose plugin)",
  pdm: "https://pdm-project.org/latest/#installation",
  go: "https://go.dev/dl/",
  deno: "https://docs.deno.com/runtime/getting_started/installation/",
  supabase: "https://supabase.com/docs/guides/local-development/cli/getting-started",
  npm: "it ships with Node.js: https://nodejs.org",
  pnpm: "corepack enable pnpm, or https://pnpm.io/installation",
  yarn: "corepack enable yarn, or https://yarnpkg.com/getting-started/install",
  bun: "https://bun.sh",
  npx: "it ships with Node.js: https://nodejs.org",
};

export function tool(name: string, purpose: string, skipWith?: "--fast"): ToolRequirement {
  const install = name === "npx convex"
    ? "install the project's dependencies (npm install), which include the convex package"
    : INSTALL[name] ?? "install it and add it to PATH";
  return { name, purpose, install, ...(skipWith ? { skipWith } : {}) };
}

export function packageManagerTool(packageManager: PackageManager): ToolRequirement {
  return tool(packageManager, "to run the project's scripts");
}

/** Looks a tool up. `npx convex` needs npx and the project's own convex package. */
export function toolAvailable(
  requirement: ToolRequirement,
  project: VerifyProject,
  findExecutable: (name: string) => string | undefined,
): boolean {
  if (requirement.name === "npx convex") {
    if (!findExecutable("npx")) return false;
    return existsSync(path.join(project.root, "node_modules", ".bin", "convex"));
  }
  return findExecutable(requirement.name) !== undefined;
}

/** Thrown before any step runs when a required tool is missing (exit code 3). */
export class VerifyToolsMissingError extends EnvironmentError {
  constructor(readonly missing: readonly ToolRequirement[]) {
    const lines = missing.map((item) =>
      `  - ${item.name}, needed ${item.purpose}: ${item.install}${item.skipWith ? `; or pass ${item.skipWith} to skip those checks` : ""}`);
    // "required tools are missing" lets --json report the code missing_tools.
    super(`praxiflow verify did not run: required tools are missing from PATH:\n${lines.join("\n")}`);
    this.name = "VerifyToolsMissingError";
  }
}

/** Unique requirements, in first-seen order. */
export function uniqueTools(requirements: readonly ToolRequirement[]): ToolRequirement[] {
  const seen = new Map<string, ToolRequirement>();
  for (const requirement of requirements) if (!seen.has(requirement.name)) seen.set(requirement.name, requirement);
  return [...seen.values()];
}
