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
