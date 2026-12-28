import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { packageManagerTool, tool } from "./tools";
import type { CommandSpec, ToolRequirement } from "./types";
import type { PackageManager, VerifyProject } from "./project";

/**
 * Which command a project runs for each check. In order of preference:
 *
 * 1. the command line praxis.architecture.json names for it (`commands`),
 * 2. a script in the root package.json (Node projects, and full-stack roots
 *    whose scripts call into each side),
 * 3. the stack's own default, the same command its generated CI runs.
 *
 * A check with none of these is "not configured", which verify reports as a
 * note rather than a failure.
 */

export type Purpose = "format" | "lint" | "typecheck" | "architecture" | "test" | "test:integration" | "contract" | "migrate" | "seed";

export interface ResolvedCommand {
  spec: CommandSpec;
  /** The tools it needs; checked before verify starts. */
  requires: ToolRequirement[];
  /** Where it came from, for notes. */
  source: "record" | "script" | "default";
  /** Node scripts and tools need the project's dependencies installed. */
  needsDependencies: boolean;
}

const SCRIPT_NAMES: Readonly<Record<Purpose, readonly string[]>> = {
  format: ["format:check", "check:format", "fmt:check"],
  lint: ["lint"],
  typecheck: ["typecheck", "type-check", "check-types", "check:types"],
  architecture: ["lint:architecture", "architecture", "arch:check", "check:architecture"],
  test: ["test:unit", "test"],
  "test:integration": ["test:integration", "test:int"],
  // The OpenAPI contract test on its own (Express defaults to vitest run test/contract).
  contract: ["test:contract"],
  // Run against a database verify started, with DATABASE_URL pointing at it.
  // Never db:migrate: on Prisma that is `migrate dev`, which writes new migrations.
  migrate: ["migrate"],
  seed: ["seed", "db:seed"],
};

/** Tools a command line may start with, so a record's command is checked like the defaults. */
const KNOWN_TOOLS = ["npm", "pnpm", "yarn", "bun", "npx", "pdm", "go", "docker", "deno", "supabase"] as const;

export function runScript(packageManager: PackageManager, script: string, cwd: string): CommandSpec {
  return { command: packageManager, args: ["run", script], cwd, display: `${packageManager} run ${script}` };
}

function fromRecord(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const line = project.record?.commands?.[purpose];
  if (!line) return undefined;
  const first = line.trim().split(/\s+/)[0];
  const known = (KNOWN_TOOLS as readonly string[]).includes(first) ? first : undefined;
  return {
    spec: { command: line, args: [], cwd: project.root, shell: true, display: line },
    requires: known ? [tool(known, `to run "${line}" (praxis.architecture.json)`)] : [],
    source: "record",
    needsDependencies: ["npm", "pnpm", "yarn", "bun", "npx"].includes(first),
  };
}

function fromScripts(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const script = SCRIPT_NAMES[purpose].find((name) => project.scripts?.[name] !== undefined);
  if (!script) return undefined;
  return {
    spec: runScript(project.packageManager, script, project.root),
    requires: [packageManagerTool(project.packageManager)],
    source: "script",
    needsDependencies: true,
  };
}

/**
 * A full-stack Node backend's own script (backend/package.json), for checks
 * the root scripts do not cover: integration tests, migrate, seed.
 */
function fromBackendScripts(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const script = SCRIPT_NAMES[purpose].find((name) => project.backendScripts?.[name] !== undefined);
  if (!script) return undefined;
  const folder = path.relative(project.root, project.backendDir).split(path.sep).join("/");
  return {
    spec: { ...runScript(project.packageManager, script, project.backendDir), display: `cd ${folder} && ${project.packageManager} run ${script}` },
    requires: [packageManagerTool(project.packageManager)],
    source: "script",
    needsDependencies: true,
  };
}

/** The nearest node_modules/.bin/<name> from `start` up to the project root. */
function localBinary(project: VerifyProject, start: string, name: string): string | undefined {
  let directory = start;
  for (;;) {
    const candidate = path.join(directory, "node_modules", ".bin", name);
    if (existsSync(candidate)) return candidate;
    if (directory === project.root) return undefined;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

/** Express's OpenAPI contract test (test/contract), run on its own with the project's Vitest. */
function expressContract(project: VerifyProject): ResolvedCommand | undefined {
  const directory = project.backendDir;
  if (!existsSync(path.join(directory, "test", "contract"))) return undefined;
  const vitest = localBinary(project, directory, "vitest");
  const prefix = directory === project.root ? "" : `cd ${path.relative(project.root, directory)} && `;
  return {
    spec: {
      command: vitest ?? "npx",
      args: vitest ? ["run", "test/contract"] : ["--no-install", "vitest", "run", "test/contract"],
      cwd: directory,
      display: `${prefix}npx vitest run test/contract`,
    },
    requires: vitest ? [] : [tool("npx", "to run the contract test")],
    source: "default",
    needsDependencies: true,
  };
}

/**
 * Astro and Angular starters, where `tsc -p tsconfig.json` reports errors that
 * are not there: it cannot resolve .astro imports, and Angular's base config
 * leaves the test globals to tsconfig.spec.json. Astro checks with
 * `astro check` (as its build does), Angular with the app and spec configs.
 */
function frameworkTypecheck(project: VerifyProject): ResolvedCommand | undefined {
  const directory = project.root;
  const has = (file: string) => existsSync(path.join(directory, file));
  if (!has("tsconfig.json")) return undefined;
  const command = (line: string, display = line): ResolvedCommand => ({
    spec: { command: line, args: [], cwd: directory, shell: true, display },
    requires: [tool("npx", "to run the TypeScript compiler")],
    source: "default",
    needsDependencies: true,
  });
  if (["astro.config.mjs", "astro.config.ts", "astro.config.js"].some(has)) {
    return command("npx --no-install astro check", "npx astro check");
  }
  if (!has("angular.json") || !has("tsconfig.app.json")) return undefined;
  const configs = ["tsconfig.app.json", "tsconfig.spec.json"].filter(has);
  return command(
    configs.map((config) => `npx --no-install tsc --noEmit -p ${config}`).join(" && "),
    configs.map((config) => `npx tsc --noEmit -p ${config}`).join(" && "),
  );
}

function nodeDefault(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const backend = project.backend;
  if (purpose === "contract" && backend?.architecture === "server" && backend.stack === "express") return expressContract(project);
  // TypeScript projects without a typecheck script (Praxis 1.x Express type-checks in "build").
  if (purpose !== "typecheck") return undefined;
  const framework = frameworkTypecheck(project);
  if (framework) return framework;
  for (const directory of [project.root, project.backendDir]) {
    if (!existsSync(path.join(directory, "tsconfig.json"))) continue;
    const tsc = localBinary(project, directory, "tsc");
    return {
      spec: {
        command: tsc ?? "npx",
        args: tsc ? ["--noEmit", "-p", "tsconfig.json"] : ["--no-install", "tsc", "--noEmit", "-p", "tsconfig.json"],
        cwd: directory,
        display: `${directory === project.root ? "" : `cd ${path.relative(project.root, directory)} && `}npx tsc --noEmit`,
      },
      requires: tsc ? [] : [tool("npx", "to run the TypeScript compiler")],
      source: "default",
      needsDependencies: true,
    };
  }
  return undefined;
}

function hasImportLinter(directory: string): boolean {
  try {
    return readFileSync(path.join(directory, "pyproject.toml"), "utf8").includes("[tool.importlinter]");
  } catch {
    return false;
  }
}

function djangoDefault(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const cwd = project.backendDir;
  const pdm = (args: string[]): ResolvedCommand => ({
    spec: { command: "pdm", args: ["run", ...args], cwd, display: `pdm run ${args.join(" ")}` },
    requires: [tool("pdm", "to run the Django project's checks")],
    source: "default",
    needsDependencies: false,
  });
  switch (purpose) {
    case "format":
      return pdm(["ruff", "format", "--check", "."]);
    case "lint":
      return pdm(["ruff", "check", "."]);
    case "typecheck":
      return pdm(["mypy", "."]);
    case "architecture":
      return hasImportLinter(cwd) ? pdm(["lint-imports"]) : undefined;
    case "test":
      return pdm(["pytest"]);
    default:
      return undefined;
  }
}

function ginDefault(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const cwd = project.backendDir;
  const go = (args: string[]): ResolvedCommand => ({
    spec: { command: "go", args, cwd, display: `go ${args.join(" ")}` },
    requires: [tool("go", "to run the Go project's checks")],
    source: "default",
    needsDependencies: false,
  });
  switch (purpose) {
    case "format":
      // gofmt -l lists the files it would change; the step fails when the list is not empty.
      return {
        spec: { command: "gofmt", args: ["-l", "."], cwd, display: "gofmt -l ." },
        requires: [tool("go", "to run gofmt")],
        source: "default",
        needsDependencies: false,
      };
    case "lint":
      return go(["vet", "./..."]);
    case "typecheck":
      return go(["build", "./..."]);
    case "test":
      return go(["test", "./..."]);
    default:
      return undefined;
  }
}

export function resolveCommand(project: VerifyProject, purpose: Purpose): ResolvedCommand | undefined {
  const recorded = fromRecord(project, purpose);
  if (recorded) return recorded;
  const script = fromScripts(project, purpose) ?? fromBackendScripts(project, purpose);
  if (script) return script;
  const backend = project.backend;
  if (backend?.architecture === "server" && backend.stack === "django") return djangoDefault(project, purpose);
  if (backend?.architecture === "server" && backend.stack === "gin") return ginDefault(project, purpose);
  return project.hasPackageJson ? nodeDefault(project, purpose) : undefined;
}

/** The install command that reproduces the lockfile, for fixes. */
export function frozenInstall(packageManager: PackageManager): string {
  switch (packageManager) {
    case "npm":
      return "npm ci";
    case "pnpm":
      return "pnpm install --frozen-lockfile";
    case "yarn":
      return "yarn install --frozen-lockfile";
    case "bun":
      return "bun install --frozen-lockfile";
  }
}
