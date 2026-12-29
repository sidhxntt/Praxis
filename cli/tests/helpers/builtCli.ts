import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Compiles the CLI from src/ into a private package so tests can run the real
 * entry point (process, terminal, stdio) without depending on a stale dist/.
 * The layout mirrors the published package: dist/, templates/ and
 * package.json side by side, so every __dirname-relative path resolves.
 *
 * The build is cached in the system temporary folder under a hash of the
 * sources, and a lock makes parallel test files share one build instead of
 * each running the compiler.
 */

const cliRoot = path.resolve(__dirname, "../..");
const repositoryRoot = path.resolve(cliRoot, "..");

export interface BuiltCli {
  entry: string;
  root: string;
  cleanup(): void;
}

function sourceHash(): string {
  const hash = createHash("sha256");
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory).sort()) {
      const file = path.join(directory, entry);
      if (statSync(file).isDirectory()) walk(file);
      else hash.update(file).update(readFileSync(file));
    }
  };
  walk(path.join(cliRoot, "src"));
  hash.update(readFileSync(path.join(cliRoot, "package.json")));
  hash.update(readFileSync(path.join(cliRoot, "tsconfig.json")));
  // Bump when the staged layout changes, so a cached build with the old layout is not reused.
  hash.update("layout 3: capability specs");
  return hash.digest("hex").slice(0, 16);
}

function sleep(milliseconds: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

export function buildCli(): BuiltCli {
  const noCleanup = () => undefined;
  // Lets the same tests run against another build, such as an older release.
  const override = process.env.PRAXIS_TEST_CLI_ENTRY;
  if (override) return { entry: override, root: path.dirname(path.dirname(override)), cleanup: noCleanup };

  const root = path.join(os.tmpdir(), `praxis-built-cli-${sourceHash()}`);
  const entry = path.join(root, "dist", "index.js");
  const lock = `${root}.lock`;
  const deadline = Date.now() + 120_000;
  while (!existsSync(entry)) {
    try {
      mkdirSync(lock);
    } catch {
      // Another test file is building the same sources. A lock left by a
      // crashed run is cleared after two minutes.
      try {
        if (Date.now() - statSync(lock).mtimeMs > 120_000) rmSync(lock, { recursive: true, force: true });
      } catch {
        // released meanwhile
      }
      if (Date.now() > deadline) throw new Error(`Timed out waiting for the CLI build lock ${lock}`);
      sleep(200);
      continue;
    }
    try {
      if (existsSync(entry)) break;
      const staging = `${root}.${process.pid}.tmp`;
      rmSync(staging, { recursive: true, force: true });
      const tsc = path.join(repositoryRoot, "node_modules", "typescript", "bin", "tsc");
      execFileSync(process.execPath, [tsc, "-p", path.join(cliRoot, "tsconfig.json"), "--outDir", path.join(staging, "dist"), "--declaration", "false", "--sourceMap", "false"], {
        stdio: "pipe",
      });
      copyFileSync(path.join(cliRoot, "package.json"), path.join(staging, "package.json"));
      symlinkSync(path.join(cliRoot, "templates"), path.join(staging, "templates"), "dir");
      // doctor reads it from the package root, as in the published package.
      symlinkSync(path.join(cliRoot, "module-changelog.json"), path.join(staging, "module-changelog.json"), "file");
      // The full verify reads the capability specs; the package has them in one file in dist/.
      symlinkSync(path.join(cliRoot, "scripts"), path.join(staging, "scripts"), "dir");
      symlinkSync(path.join(repositoryRoot, "node_modules"), path.join(staging, "node_modules"), "dir");
      rmSync(root, { recursive: true, force: true });
      renameSync(staging, root);
    } finally {
      rmSync(lock, { recursive: true, force: true });
    }
  }
  return { entry, root, cleanup: noCleanup };
}
