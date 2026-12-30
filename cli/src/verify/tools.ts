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
  uv: "https://docs.astral.sh/uv/getting-started/installation/",
  go: "https://go.dev/dl/",
  deno: "https://docs.deno.com/runtime/getting_started/installation/",
  supabase: "https://supabase.com/docs/guides/local-development/cli/getting-started",
  npm: "it ships with Node.js: https://nodejs.org",
  pnpm: "corepack enable pnpm, or https://pnpm.io/installation",
  yarn: "corepack enable yarn, or https://yarnpkg.com/getting-started/install",
  bun: "https://bun.sh",
  npx: "it ships with Node.js: https://nodejs.org",
};

/** Docker is usable only when its daemon answers, not merely when the CLI is on PATH. */
const READY: Readonly<Record<string, ToolRequirement["ready"]>> = {
  docker: {
    args: ["info", "--format", "{{.ServerVersion}}"],
    notReady: "is installed but its daemon is not running (start Docker Desktop, or the Docker service)",
  },
};

export function tool(name: string, purpose: string, skipWith?: "--fast"): ToolRequirement {
  const install = name === "npx convex"
    ? "install the project's dependencies (npm install), which include the convex package"
    : INSTALL[name] ?? "install it and add it to PATH";
  const ready = READY[name];
  return { name, purpose, install, ...(skipWith ? { skipWith } : {}), ...(ready ? { ready } : {}) };
}

/** A tool requirement with something else that satisfies it, such as a database URL instead of Docker. */
export function toolOr(requirement: ToolRequirement, alternative: string): ToolRequirement {
  return { ...requirement, alternative };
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
  // A Supabase project pins both in package.json; verify runs the project's own copy when it is installed.
  if ((requirement.name === "supabase" || requirement.name === "deno") && existsSync(path.join(project.root, "node_modules", ".bin", requirement.name))) {
    return true;
  }
  return findExecutable(requirement.name) !== undefined;
}

/** Thrown before any step runs when a required tool is missing (exit code 3). */
export class VerifyToolsMissingError extends EnvironmentError {
  /**
   * `missing`: tools not on PATH. `notReady`: tools on PATH that do not work
   * (Docker without its daemon), each with what the tool said.
   */
  constructor(
    readonly missing: readonly ToolRequirement[],
    readonly notReady: ReadonlyArray<{ requirement: ToolRequirement; detail: string }> = [],
  ) {
    const options = (item: ToolRequirement) =>
      `${item.alternative ? `; or ${item.alternative}` : ""}${item.skipWith ? `; or pass ${item.skipWith} to skip those checks` : ""}`;
    const lines = [
      ...missing.map((item) => `  - ${item.name}, needed ${item.purpose}: ${item.install}${options(item)}`),
      ...notReady.map(({ requirement, detail }) =>
        `  - ${requirement.name}, needed ${requirement.purpose}, ${requirement.ready?.notReady ?? "does not work"}: ${detail}${options(requirement)}`),
    ];
    // "required tools are missing" lets --json report the code missing_tools.
    const where = notReady.length === 0 ? "missing from PATH" : missing.length === 0 ? "missing or not running" : "missing from PATH or not running";
    super(`praxiflow verify did not run: required tools are ${where}:\n${lines.join("\n")}`);
    this.name = "VerifyToolsMissingError";
  }
}

/**
 * Unique requirements, in first-seen order. Steps that need the same tool
 * are merged: every purpose is named, and a way to do without the tool is
 * offered only when it covers every one of them (set a database URL and
 * pass --fast, for example).
 */
export function uniqueTools(requirements: readonly ToolRequirement[]): ToolRequirement[] {
  const groups = new Map<string, ToolRequirement[]>();
  for (const requirement of requirements) groups.set(requirement.name, [...(groups.get(requirement.name) ?? []), requirement]);
  return [...groups.values()].map((group) => {
    if (group.length === 1) return group[0];
    const purposes = [...new Set(group.map((item) => item.purpose))];
    const merged: ToolRequirement = { ...group[0], purpose: purposes.join(" and ") };
    delete merged.skipWith;
    delete merged.alternative;
    const skips = new Set(group.map((item) => item.skipWith));
    if (skips.size === 1 && group[0].skipWith && group.every((item) => !item.alternative)) {
      merged.skipWith = group[0].skipWith;
      return merged;
    }
    const ways = group.map((item) => item.alternative ?? (item.skipWith ? `pass ${item.skipWith}` : undefined));
    if (ways.every((way) => way !== undefined)) merged.alternative = [...new Set(ways)].join(" and ");
    return merged;
  });
}
