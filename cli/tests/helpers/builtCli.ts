import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Compiles the CLI from src/ into a private temporary package so tests can run
 * the real entry point (process, terminal, stdio) without depending on a
 * stale dist/. The layout mirrors the published package: dist/, templates/
 * and package.json side by side, so every __dirname-relative path resolves.
 */

const cliRoot = path.resolve(__dirname, "../..");
const repositoryRoot = path.resolve(cliRoot, "..");

export interface BuiltCli {
  entry: string;
  root: string;
  cleanup(): void;
}

export function buildCli(): BuiltCli {
  // Lets the same tests run against another build, such as an older release.
  const override = process.env.PRAXIS_TEST_CLI_ENTRY;
  if (override) return { entry: override, root: path.dirname(path.dirname(override)), cleanup: () => undefined };
  const root = mkdtempSync(path.join(os.tmpdir(), "praxis-built-cli-"));
  const tsc = path.join(repositoryRoot, "node_modules", "typescript", "bin", "tsc");
  execFileSync(process.execPath, [tsc, "-p", path.join(cliRoot, "tsconfig.json"), "--outDir", path.join(root, "dist"), "--declaration", "false", "--sourceMap", "false"], {
    stdio: "pipe",
  });
  copyFileSync(path.join(cliRoot, "package.json"), path.join(root, "package.json"));
  symlinkSync(path.join(cliRoot, "templates"), path.join(root, "templates"), "dir");
  symlinkSync(path.join(repositoryRoot, "node_modules"), path.join(root, "node_modules"), "dir");
  return {
    entry: path.join(root, "dist", "index.js"),
    root,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}
