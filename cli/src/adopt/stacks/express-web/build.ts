import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { sha256 } from "../../../lifecycle/fingerprints";
import type { Finding } from "../../../verify/types";
import { finding } from "../../stack";

/*
 * The build of the frontend, recorded on the old code and compared later:
 * every file it writes, by the hash of its contents. It is built twice, the
 * second time with the project in a folder of another name, and what differs
 * by itself (a build number, a path) is not compared.
 */

export const buildSchema = z.strictObject({
  $comment: z.string(),
  /** By its path in the output folder: a SHA-256. */
  files: z.record(z.string(), z.string()),
  /** Whether both builds wrote the same files, so a file more or less means something. */
  exact: z.boolean(),
});
export type BuildRecord = z.infer<typeof buildSchema>;

const COMMENT = "What the frontend's build wrote on the old code, by file. praxiflow adopt compares the later builds with it.";

/** What a build leaves for the next one, and what only a debugger reads. */
const LEFT_OUT = /(?:^|\/)(?:cache|trace|\.vite|\.cache)(?:\/|$)|\.map$/;

/** Every file below a folder, by the hash of its contents. Undefined when there is none. */
export async function builtFiles(folder: string): Promise<Map<string, string> | undefined> {
  const files = new Map<string, string>();
  const walk = async (at: string): Promise<void> => {
    for (const entry of await readdir(path.join(folder, at), { withFileTypes: true })) {
      const file = at ? `${at}/${entry.name}` : entry.name;
      if (LEFT_OUT.test(file)) continue;
      if (entry.isDirectory()) await walk(file);
      else if (entry.isFile()) files.set(file, sha256(await readFile(path.join(folder, file))));
    }
  };
  await walk("").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  return files.size ? files : undefined;
}

export function recordBuild(first: ReadonlyMap<string, string>, second: ReadonlyMap<string, string>): BuildRecord {
  const same = [...first].filter(([file, hash]) => second.get(file) === hash).sort(([a], [b]) => (a < b ? -1 : 1));
  return { $comment: COMMENT, files: Object.fromEntries(same), exact: same.length === first.size && first.size === second.size };
}

/** Runs `use` while the copy of the project has another name. `directory`, where commands start, stays: they go to the other folder themselves. */
export async function underAnotherName<T>(copy: string, directory: string, use: (copy: string) => Promise<T>): Promise<T> {
  const other = `${copy}-again`;
  await rename(copy, other);
  try {
    await mkdir(directory, { recursive: true });
    return await use(other);
  } finally {
    await rm(copy, { recursive: true, force: true });
    await rename(other, copy);
  }
}

export const clear = async (folders: readonly string[]): Promise<void> => {
  for (const folder of folders) await rm(folder, { recursive: true, force: true });
};

/**
 * Where a build may write, as folders: those of `outputs` that are in the
 * project's copy and do not hold the frontend itself. They are emptied before
 * a build, and a setting may name any place.
 */
export function outputFolders(copy: string, frontend: string, outputs: readonly string[]): string[] {
  const within = (parent: string, child: string) => {
    const relative = path.relative(parent, child);
    return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  const place = path.join(copy, frontend);
  return [...new Set(outputs)].filter((output) => !path.isAbsolute(output)).map((output) => path.join(place, output)).filter((folder) => within(copy, folder) && !within(folder, place));
}

const list = (items: readonly string[]) => (items.length > 6 ? `${items.slice(0, 6).join(", ")} and ${items.length - 6} more` : items.join(", "));

/** What a later build wrote that the old code's did not, and the other way round. */
export function buildFindings(before: BuildRecord, now: ReadonlyMap<string, string>): Finding[] {
  const gone = Object.keys(before.files).filter((file) => !now.has(file));
  const changed = Object.keys(before.files).filter((file) => now.has(file) && now.get(file) !== before.files[file]);
  const added = before.exact ? [...now.keys()].filter((file) => !(file in before.files)) : [];
  if (gone.length + changed.length + added.length === 0) return [];
  const said = [["changed", changed], ["gone", gone], ["new", added]].filter(([, files]) => files.length > 0).map(([what, files]) => `- ${what}: ${list(files as string[])}`);
  return [finding("frontend-build", `The frontend's build does not write what the old code's did.\n${said.join("\n")}`, "Its files are what they were, so something it is built with changed: a version in the lockfile (install without updating anything), a setting, or a value under \"environment\" of \"frontend\" in praxis.adoption.json. A new name of a file means new contents. If the person wants the change, add \"build\" to \"accepted\" of \"frontend\" there, with the reason.")];
}
