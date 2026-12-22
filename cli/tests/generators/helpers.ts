import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PraxisConfig } from "../../src/config/schema";
import { PrismaTools } from "../../src/generators/tools";
import { flowConfig, generate } from "../lifecycle/helpers";

export { cleanupScratch, scratch, VERSION } from "../lifecycle/helpers";

/** The clock every test pins, so migration folders are predictable. */
export const NOW = new Date(Date.UTC(2026, 11, 22, 9, 0, 0));

/**
 * Stand-ins for the project's Prisma CLI (the projects here are not
 * installed): diff returns a stable SQL comment derived from the schemas, and
 * generate records that it ran.
 */
export function stubPrisma(): PrismaTools & { generated: string[]; diffs: Array<{ from: string; to: string }> } {
  const generated: string[] = [];
  const diffs: Array<{ from: string; to: string }> = [];
  return {
    generated,
    diffs,
    async diff({ from, to }) {
      diffs.push({ from, to });
      return `-- stub migrate diff ${hash(from).slice(0, 8)} -> ${hash(to).slice(0, 8)}\n`;
    },
    async generate(backendDir) {
      generated.push(backendDir);
    },
  };
}

function hash(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** An Express backend as this build generates it (no install, no git). */
export async function expressProject(overrides: Partial<Record<string, unknown>> = {}): Promise<string> {
  const config: PraxisConfig = flowConfig({
    backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    ...overrides,
  });
  return generate(config);
}

/** Every file under a folder with its SHA-256, for "nothing changed" checks. */
export async function snapshot(root: string, skip: string[] = []): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory() && skip.includes(path.relative(root, absolute).split(path.sep).join("/"))) continue;
      if (entry.isDirectory()) await walk(absolute);
      else files[path.relative(root, absolute).split(path.sep).join("/")] = hash(await readFile(absolute));
    }
  };
  await walk(root);
  return files;
}

export async function read(root: string, file: string): Promise<string> {
  return readFile(path.join(root, ...file.split("/")), "utf8");
}
