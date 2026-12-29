import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { expect } from "vitest";
import { buildCommandSchema } from "../../src/cli/outputSchemas";
import { runCli } from "../../src/cli/run";
import { referenceFolder } from "../../src/adopt/handover";
import { cleanupScratch as cleanup, scratch } from "../lifecycle/helpers";

export { scratch } from "../lifecycle/helpers";
export { snapshot } from "../generators/helpers";

export const FIXTURES = path.resolve(__dirname, "fixtures");

const validate = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true })
  .compile(buildCommandSchema("adopt"));

export function expectValid(document: unknown): void {
  expect(validate(JSON.parse(JSON.stringify(document))), JSON.stringify(validate.errors)).toBe(true);
}

const repositories: string[] = [];

/** Removes the test repositories, and the reference folders adopt made for them. */
export async function cleanupScratch(): Promise<void> {
  await Promise.all(repositories.splice(0).map((root) => rm(referenceFolder(root), { recursive: true, force: true })));
  await cleanup();
}

/** Git in a test repository, with nothing from the machine's own Git settings. */
export function git(root: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export async function write(root: string, files: Readonly<Record<string, string | null>>): Promise<void> {
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(root, file);
    if (contents === null) await rm(target, { recursive: true, force: true });
    else {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, contents);
    }
  }
}

export function commit(root: string, message = "change"): void {
  git(root, "add", "--all");
  git(root, "commit", "--quiet", "--allow-empty", "--message", message);
}

export const read = (root: string, file: string) => readFile(path.join(root, file), "utf8");

/** The flat Express API as a committed repository on a branch of its own, with these files changed (null removes one). */
export async function repository(changes: Readonly<Record<string, string | null>> = {}, options: { branch?: string | null } = {}): Promise<string> {
  const root = path.join(await scratch("praxis-adopt-test-"), "orders-api");
  await cp(path.join(FIXTURES, "express-flat"), root, { recursive: true });
  repositories.push(root);
  // The fixture's lockfile would be 200 KB; the tests that install write a real one.
  await write(root, { "package-lock.json": "{}\n", ".gitignore": "node_modules\ndist\n.env\nsrc/db/client\n", ...changes });
  git(root, "init", "--quiet", "--initial-branch=main");
  commit(root, "the project as it was");
  if (options.branch !== null) git(root, "switch", "--quiet", "--create", options.branch ?? "adopt-praxis");
  return root;
}

/** package.json of the fixture with these packages changed (null removes one). */
export async function manifest(packages: Readonly<Record<string, string | null>>, fields: Record<string, unknown> = {}): Promise<string> {
  const json = JSON.parse(await readFile(path.join(FIXTURES, "express-flat/package.json"), "utf8")) as Record<string, Record<string, string>>;
  for (const [name, version] of Object.entries(packages)) {
    delete json.dependencies[name];
    delete json.devDependencies[name];
    if (version !== null) json.dependencies[name] = version;
  }
  return `${JSON.stringify({ ...json, ...fields }, null, 2)}\n`;
}

/** Runs the command with --json, checks the document against the schema and gives the exit code. */
export async function adopt(root: string, ...args: string[]): Promise<{ data: any; exitCode: number }> {
  let printed = "";
  const exitCode = await runCli(["adopt", ...args, "--project", root, "--json"], { create: async () => undefined, write: (text) => { printed += text; } })
    .then(() => 0, (error: { exitCode: number }) => error.exitCode);
  const data = JSON.parse(printed);
  expectValid(data);
  return { data, exitCode };
}
