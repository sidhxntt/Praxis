import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { GeneratorError } from "./types";

/**
 * The project's own Prisma CLI, which the resource generator runs twice:
 * `prisma migrate diff` to write the migration for the new model (it reads
 * only two schema files, so no database is needed) and `prisma generate`
 * afterwards, so the typed client knows the model and the type check passes.
 */
export interface PrismaTools {
  /** The SQL that takes a database from the `from` schema to the `to` schema. */
  diff(input: { backendDir: string; from: string; to: string }): Promise<string>;
  /** Regenerates the Prisma client (src/generated). */
  generate(backendDir: string): Promise<void>;
}

export const defaultPrismaTools: PrismaTools = {
  async diff({ backendDir, from, to }) {
    const cli = resolvePrismaCli(backendDir);
    const work = await mkdtemp(path.join(os.tmpdir(), "praxis-migrate-diff-"));
    try {
      const before = path.join(work, "before.prisma");
      const after = path.join(work, "after.prisma");
      const output = path.join(work, "migration.sql");
      await writeFile(before, from);
      await writeFile(after, to);
      await run(process.execPath, [cli, "migrate", "diff", "--from-schema", before, "--to-schema", after, "--script", "--output", output], backendDir);
      return await readFile(output, "utf8");
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  },
  async generate(backendDir) {
    await run(process.execPath, [resolvePrismaCli(backendDir), "generate"], backendDir);
  },
};

/**
 * The migration SQL, or the refusal: a missing Prisma CLI is an environment
 * error (exit code 3) and a schema Prisma rejects is a composition error
 * (exit code 4). Either way nothing was written.
 */
export async function migrateDiffOrError(tools: PrismaTools, input: { backendDir: string; from: string; to: string; schemaFile: string }): Promise<string> {
  try {
    return await tools.diff(input);
  } catch (error) {
    if (error instanceof GeneratorError) throw error;
    throw new GeneratorError(
      "conflict",
      `prisma migrate diff could not compare ${input.schemaFile} before and after the change, so nothing was written:\n${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

function resolvePrismaCli(backendDir: string): string {
  try {
    const require = createRequire(path.join(backendDir, "package.json"));
    const manifestPath = require.resolve("prisma/package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin?: string | Record<string, string> };
    const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.prisma;
    if (!bin) throw new Error("prisma declares no bin");
    return path.join(path.dirname(manifestPath), bin);
  } catch {
    throw new GeneratorError(
      "missing_tools",
      `The resource generator writes its migration with the project's Prisma CLI (prisma migrate diff), which is not installed in ${backendDir}. Install the project's dependencies first (for example npm install), then run the generator again. Nothing was written.`,
    );
  }
}

/**
 * The project's own Prettier (Express ships it, with format and format:check),
 * run over the TypeScript and JavaScript a generator wrote, so the code passes
 * the project's format check whatever the names' lengths. The project's
 * .prettierrc.json and .prettierignore apply. Returns false when the project
 * has no Prettier (a project written before it did), and throws when it fails.
 */
export async function formatWithProjectPrettier(backendDir: string, files: readonly string[]): Promise<boolean> {
  const code = files.filter((file) => /\.(?:[cm]?[jt]s|tsx|jsx)$/.test(file));
  if (code.length === 0) return true;
  let cli: string;
  try {
    const require = createRequire(path.join(backendDir, "package.json"));
    const manifestPath = require.resolve("prettier/package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { bin?: string | Record<string, string> };
    const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.prettier;
    if (!bin) return false;
    cli = path.join(path.dirname(manifestPath), bin);
  } catch {
    return false;
  }
  await run(process.execPath, [cli, "--write", "--log-level", "warn", ...code], backendDir, "prettier --write");
  return true;
}

function run(command: string, args: string[], cwd: string, label?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: "1", CHECKPOINT_DISABLE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString("utf8"); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${label ?? `prisma ${args[1]} ${args[2] ?? ""}`.replace("  ", " ")} exited with code ${code}:\n${output.trim()}`));
    });
  });
}
