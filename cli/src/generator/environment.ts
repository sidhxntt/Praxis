import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, statSync } from "node:fs";
import path from "node:path";

/** Finds an executable on PATH without running it. */
export function findExecutable(
  name: string,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const searchPath = env.PATH ?? env.Path ?? "";
  const directories = searchPath.split(path.delimiter).filter(Boolean);
  const extensions = platform === "win32"
    ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
    : [""];
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = path.join(directory, `${name}${extension}`);
      try {
        if (!statSync(candidate).isFile()) continue;
        if (platform !== "win32") accessSync(candidate, constants.X_OK);
        return candidate;
      } catch {
        // not here
      }
    }
  }
  return undefined;
}

/** The first line `<name> --version` prints, or undefined when it cannot run. */
export function readToolVersion(name: string, cwd?: string): string | undefined {
  try {
    const result = spawnSync(name, ["--version"], {
      cwd,
      encoding: "utf8",
      timeout: 15_000,
      // npm, pnpm and Yarn are .cmd shims on Windows, which only a shell runs.
      shell: process.platform === "win32",
      env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" },
    });
    if (result.status !== 0) return undefined;
    return result.stdout.trim().split(/\r?\n/)[0] || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Praxis Flow projects support Yarn 1 (classic) only. Yarn 2 and later
 * ("Berry") install with Plug'n'Play by default, write a different lockfile
 * and replace `--frozen-lockfile` with `--immutable`, so the generated
 * workspace, Dockerfiles and CI would not work with it. Returns the reason to
 * stop, or undefined when the version is Yarn 1 or unknown.
 */
export function unsupportedYarn(version: string | undefined): string | undefined {
  const major = version === undefined ? Number.NaN : Number.parseInt(version, 10);
  if (Number.isNaN(major) || major < 2) return undefined;
  return (
    `Praxis Flow projects use Yarn 1 (classic), but "yarn --version" reports ${version}. ` +
    `Yarn ${major} installs with Plug'n'Play and its own lockfile format, which the generated workspace, Dockerfiles and CI do not support. ` +
    `Install Yarn 1 (npm install --global yarn@1), choose another package manager with --pm npm, pnpm or bun, ` +
    `or pass --no-install and install later with Yarn 1.`
  );
}

/** Where to get each tool Praxis may run after composing. */
export const TOOL_HINTS: Readonly<Record<string, string>> = {
  git: "https://git-scm.com/downloads",
  pdm: "https://pdm-project.org/latest/#installation",
  go: "https://go.dev/dl/",
  npm: "it ships with Node.js: https://nodejs.org",
  pnpm: "corepack enable pnpm, or https://pnpm.io/installation",
  yarn: "corepack enable yarn, or https://yarnpkg.com/getting-started/install",
  bun: "https://bun.sh",
};

/**
 * The root of the Git work tree that contains `start`, if any. Walks up from
 * the nearest existing ancestor looking for a `.git` directory or file (a file
 * marks a linked worktree or submodule).
 */
export function findGitRoot(start: string): string | undefined {
  let directory = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(directory, ".git"))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}
