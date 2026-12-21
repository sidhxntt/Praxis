import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CommandResult, CommandRunner, CommandSpec, HttpGet } from "../../src/verify/types";

/** Temporary folders made by a test file; remove them in afterEach. */
export const temporaryRoots: string[] = [];

export function removeTemporaryRoots(): void {
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
}

export interface FakeProjectOptions {
  config?: Record<string, unknown>;
  packageJson?: Record<string, unknown> | false;
  record?: Record<string, unknown> | string;
  files?: Record<string, string>;
  /** Create node_modules (dependencies installed). */
  installed?: boolean;
}

export const expressConfig = {
  schemaVersion: 3,
  praxisVersion: "1.4.6",
  name: "shop",
  projectType: "backend",
  language: "typescript",
  backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
  deployment: [],
  packageManager: "npm",
};

/** A folder with praxis.config.json and whatever else the test needs; no Praxis templates. */
export function fakeProject(options: FakeProjectOptions = {}): string {
  const root = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-"));
  temporaryRoots.push(root);
  writeFileSync(path.join(root, "praxis.config.json"), JSON.stringify(options.config ?? expressConfig, null, 2));
  if (options.packageJson !== false) {
    const packageJson = options.packageJson ?? { name: "shop", private: true, scripts: { lint: "eslint .", test: "vitest run" } };
    writeFileSync(path.join(root, "package.json"), JSON.stringify(packageJson, null, 2));
  }
  if (options.record !== undefined) {
    writeFileSync(
      path.join(root, "praxis.architecture.json"),
      typeof options.record === "string" ? options.record : JSON.stringify(options.record, null, 2),
    );
  }
  for (const [file, contents] of Object.entries(options.files ?? {})) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), contents);
  }
  if (options.installed) mkdirSync(path.join(root, "node_modules", ".bin"), { recursive: true });
  return root;
}

export interface RecordedCommand extends CommandSpec {
  timeoutMs?: number;
}

/**
 * A command runner that answers from a table keyed by the command's display
 * form (or a prefix of it), and records every call.
 */
export function fakeRunner(answers: Record<string, Partial<CommandResult>> = {}): CommandRunner & { calls: RecordedCommand[] } {
  const calls: RecordedCommand[] = [];
  const runner = (async (spec: CommandSpec, options?: { timeoutMs?: number }) => {
    calls.push({ ...spec, timeoutMs: options?.timeoutMs });
    const key = Object.keys(answers).find((candidate) => spec.display === candidate || spec.display.startsWith(candidate));
    const answer = key ? answers[key] : {};
    return { code: 0, output: "", ...answer };
  }) as CommandRunner & { calls: RecordedCommand[] };
  runner.calls = calls;
  return runner;
}

export function fakeHttp(statuses: Record<string, number> = {}): HttpGet & { urls: string[] } {
  const urls: string[] = [];
  const get = (async (url: string) => {
    urls.push(url);
    const pathname = new URL(url).pathname;
    const status = statuses[pathname] ?? 200;
    return { status, body: status === 0 ? "connect ECONNREFUSED" : "{}" };
  }) as HttpGet & { urls: string[] };
  get.urls = urls;
  return get;
}

/** Every tool is on PATH. */
export const allTools = (name: string) => `/usr/bin/${name}`;

/** A clock that advances by a fixed step on every reading, so durations are deterministic. */
export function steppingClock(step = 0): () => number {
  let now = 0;
  return () => {
    now += step;
    return now;
  };
}
