import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { expect } from "vitest";
import { buildCommandSchema } from "../../src/cli/outputSchemas";
import { runCli } from "../../src/cli/run";
import { referenceFolder } from "../../src/adopt/handover";
import { fingerprintsDigest, sha256 } from "../../src/lifecycle/fingerprints";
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
  // The folder it is given only: at a repository's root, that is everything.
  git(root, "add", "--all", ".");
  git(root, "commit", "--quiet", "--allow-empty", "--message", message);
}

export const read = (root: string, file: string) => readFile(path.join(root, file), "utf8");

/** What the other people of a repository have beside the backend's folder. */
const OTHERS: Readonly<Record<string, string>> = {
  "README.md": "# Shop\n\nserver/ is the API, web/ the website and mobile/ the app.\n",
  "AGENTS.md": "# Shop\n\nUse English in commits.\n",
  "Makefile": "api:\n\tcd server && npm run dev\n",
  "web/package.json": '{"name":"web","private":true,"dependencies":{"next":"16.0.0","react-dom":"^19.0.0"}}\n',
  "web/app/page.tsx": "export default function Page() {\n  return <h1>Orders</h1>;\n}\n",
  "mobile/pubspec.yaml": "name: orders_app\n",
  "mobile/lib/main.dart": "void main() {}\n",
};

/**
 * The flat Express API as a committed repository on a branch of its own, with
 * these files changed (null removes one). With a folder, the API is in that
 * folder of a larger repository; the path returned is the API's. Another stack
 * gives the folder of its own fixture, which is taken as it is.
 */
export async function repository(changes: Readonly<Record<string, string | null>> = {}, options: { branch?: string | null; folder?: string; others?: Readonly<Record<string, string | null>>; fixture?: string } = {}): Promise<string> {
  const top = path.join(await scratch("praxis-adopt-test-"), options.folder ? "shop" : "orders-api");
  const root = path.join(top, options.folder ?? "");
  await cp(options.fixture ?? path.join(FIXTURES, "express-flat"), root, { recursive: true });
  repositories.push(root);
  if (options.folder && options.fixture) await write(top, { ...OTHERS, ...options.others });
  else if (options.folder) {
    const workflow = (await read(root, ".github/workflows/deploy.yml")).replace("    runs-on: ubuntu-latest\n", `    runs-on: ubuntu-latest\n    defaults:\n      run:\n        working-directory: ${options.folder}\n`);
    await write(root, { ".github": null });
    await write(top, { ...OTHERS, ".github/workflows/deploy.yml": workflow, ...options.others });
  }
  // The fixture's lockfile would be 200 KB; the tests that install write a real one.
  await write(root, { ...(options.fixture ? {} : { "package-lock.json": "{}\n", ".gitignore": "node_modules\ndist\n.env\nsrc/db/client\n" }), ...changes });
  git(top, "init", "--quiet", "--initial-branch=main");
  commit(top, "the project as it was");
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

/** Makes an adopted project look as an older Praxis left it: `untouched` written differently, and another version recorded. Returns that file's current text. */
export async function fromOlderPraxis(root: string, untouched: string): Promise<string> {
  const current = await read(root, untouched);
  const older = `// An older foundation wrote this line.\n${current}`;
  const prints = JSON.parse(await read(root, "praxis.fingerprints.json"));
  prints.files[untouched] = sha256(Buffer.from(older));
  prints.files["src/app.ts"] = "0".repeat(64);
  prints.praxisVersion = "2.5.0";
  const text = `${JSON.stringify(prints, null, 2)}\n`;
  const config = JSON.parse(await read(root, "praxis.config.json"));
  await write(root, {
    [untouched]: older,
    "praxis.fingerprints.json": text,
    "praxis.config.json": `${JSON.stringify({ ...config, praxisVersion: "2.5.0", fingerprints: fingerprintsDigest(text) }, null, 2)}\n`,
  });
  return current;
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
