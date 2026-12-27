#!/usr/bin/env node
// The templates' media: web/public/templates-media/<id>/ holds every file once
// (the website serves it from there), and templates/ui.<id>/media.lock.json
// lists them for the CLI's gallery and for generated projects.
//
//   node scripts/ui/media.mjs lock <id...|--all>    write the lock and copy the essentials
//   node scripts/ui/media.mjs check <id...|--all>   verify both, and the weight budgets
//   node scripts/ui/media.mjs pin                   record the last media commit in every lock that has none
//   node scripts/ui/media.mjs pin <commit>          record this commit in every lock (after a squash merge)
//
// The essentials ("essentials" in template.json: the stills the page needs to be
// complete) are copied to files/shared/public/templates-media/<id>/, which is in the
// npm package. `pin` is run at integration, after the media is committed: it
// checks that the commit holds exactly the locked files. A template whose media
// did not change keeps its address; locking changed files drops it.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { coreFile, templateIds, templatesRoot } from "./hero-targets.mjs";

const run = promisify(execFile);
const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MEDIA_IN_REPOSITORY = "web/public/templates-media";
export const mediaRoot = path.join(repositoryRoot, MEDIA_IN_REPOSITORY);
const RAW_BASE = "https://raw.githubusercontent.com/sidhxntt/Praxis";

/** Weight budgets in bytes (the design's "Media weight rules"). */
export const MEDIA_BUDGETS = { essentials: 400 * 1024, desktopFilm: 7_000_000, phoneFilm: 2_000_000, visit: 10_000_000 };

const essentialsFolder = (id) => path.join(templatesRoot, `ui.${id}`, "files", "shared", "public", "templates-media", id);
const lockFile = (id) => path.join(templatesRoot, `ui.${id}`, "media.lock.json");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function walk(root, relative = "") {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await walk(root, child));
    else files.push(child);
  }
  return files.sort();
}

async function readJson(file) {
  try { return JSON.parse(await readFile(file, "utf8")); } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** The lock a template's media should have now. `base` is kept while the files are the ones it was pinned for. */
export async function expectedLock(id) {
  const folder = path.join(mediaRoot, id);
  if (!existsSync(folder)) throw new Error(`${id}: no media in ${MEDIA_IN_REPOSITORY}/${id}/`);
  const template = await readJson(path.join(templatesRoot, `ui.${id}`, "template.json"));
  const essentials = new Set(template?.essentials ?? []);
  const files = [];
  for (const file of await walk(folder)) {
    const bytes = await readFile(path.join(folder, file));
    files.push({ path: file, size: bytes.length, sha256: sha256(bytes), ...(essentials.delete(file) ? { essential: true } : {}) });
  }
  if (essentials.size) throw new Error(`${id}: template.json names essentials that are not in its media: ${[...essentials].join(", ")}`);
  const previous = await readJson(lockFile(id));
  const plain = (list) => JSON.stringify(list?.map(({ path: file, sha256: digest }) => [file, digest]));
  return { version: 1, template: id, base: plain(previous?.files) === plain(files) ? previous.base : null, files };
}

/** One line per file, so a change to one film frame is a one-line diff. */
export function serializeLock(lock) {
  const files = lock.files.map((file) => `    ${JSON.stringify(file)}`).join(",\n");
  return `{\n  "version": ${lock.version},\n  "template": ${JSON.stringify(lock.template)},\n  "base": ${JSON.stringify(lock.base)},\n  "files": [\n${files}\n  ]\n}\n`;
}

async function writeAtomic(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, contents);
  await rename(`${file}.tmp`, file);
}

export async function writeLock(id) {
  const lock = await expectedLock(id);
  await writeAtomic(lockFile(id), serializeLock(lock));
  await rm(essentialsFolder(id), { recursive: true, force: true });
  for (const file of lock.files.filter((item) => item.essential)) {
    const target = path.join(essentialsFolder(id), file.path);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(mediaRoot, id, file.path), target);
  }
  return lock;
}

const total = (files) => files.reduce((sum, file) => sum + file.size, 0);
const inFolder = (files, pattern) => files.filter((file) => pattern.test(file.path));

/** Stale locks and essentials, broken budgets, and files the core never mentions. */
export async function checkMedia(id) {
  const problems = [];
  const lock = await readJson(lockFile(id));
  if (!lock) return [`ui.${id}/media.lock.json is missing (run node scripts/ui/media.mjs lock ${id})`];
  if (serializeLock(await expectedLock(id)) !== await readFile(lockFile(id), "utf8")) {
    problems.push(`ui.${id}/media.lock.json is stale (run node scripts/ui/media.mjs lock ${id})`);
  }
  const copied = existsSync(essentialsFolder(id)) ? await walk(essentialsFolder(id)) : [];
  const essentials = lock.files.filter((file) => file.essential);
  if (copied.join() !== essentials.map((file) => file.path).join()) problems.push(`ui.${id}: the packaged essentials differ from template.json (run node scripts/ui/media.mjs lock ${id})`);
  for (const file of essentials) {
    const bytes = await readFile(path.join(essentialsFolder(id), file.path)).catch(() => Buffer.alloc(0));
    if (sha256(bytes) !== file.sha256) problems.push(`ui.${id}: packaged ${file.path} differs from ${MEDIA_IN_REPOSITORY}/${id}/`);
  }
  const phone = inFolder(lock.files, /-m\//);
  const paused = inFolder(lock.files, /-hd(-m)?\//);
  const film = inFolder(lock.files, /\//).filter((file) => !phone.includes(file) && !paused.includes(file));
  const visit = lock.files.filter((file) => !phone.includes(file) && !paused.includes(file));
  for (const [name, files, budget] of [
    ["essentials", essentials, MEDIA_BUDGETS.essentials],
    ["desktop film", film, MEDIA_BUDGETS.desktopFilm],
    ["phone film", phone.filter((file) => !paused.includes(file)), MEDIA_BUDGETS.phoneFilm],
    ["desktop visit", visit, MEDIA_BUDGETS.visit],
  ]) {
    if (total(files) > budget) problems.push(`ui.${id}: the ${name} is ${(total(files) / 1e6).toFixed(2)} MB, over its budget of ${(budget / 1e6).toFixed(2)} MB`);
  }
  // Only what the page loads belongs here: a top-level file by its name, a folder by its name.
  const core = await readFile(path.join(templatesRoot, `ui.${id}`, "files", "core-ts", coreFile(id)), "utf8").catch(() => "");
  for (const name of new Set(lock.files.map((file) => file.path.split("/")[0]))) {
    if (!core.includes(name.replace(/-m$|-hd(-m)?$/, ""))) problems.push(`ui.${id}: the core never mentions ${name}; do not ship it`);
  }
  return problems;
}

/** Records the commit the files are downloaded from, after checking that it holds exactly them. */
export async function pinLocks(commit, ids) {
  if (!ids) {
    ids = [];
    for (const id of templateIds()) if (commit || !(await expectedLock(id)).base) ids.push(id);
    if (!ids.length) return { hash: "", ids };
  }
  const git = async (...args) => (await run("git", args, { cwd: repositoryRoot, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 })).stdout;
  const hash = commit
    ? (await git("rev-parse", "--verify", `${commit}^{commit}`)).toString().trim()
    : (await git("log", "-1", "--format=%H", "--", MEDIA_IN_REPOSITORY)).toString().trim();
  if (!hash) throw new Error("the media is not committed yet");
  for (const id of ids) {
    const lock = await expectedLock(id);
    const prefix = `${MEDIA_IN_REPOSITORY}/${id}/`;
    const committed = (await git("ls-tree", "-r", "--name-only", "-z", hash, prefix)).toString().split("\0").filter(Boolean).sort();
    const listed = lock.files.map((file) => prefix + file.path);
    if (committed.join("\0") !== listed.join("\0")) throw new Error(`${id}: commit ${hash} does not hold the locked files`);
    for (const file of lock.files) {
      if (sha256(await git("cat-file", "blob", `${hash}:${prefix}${file.path}`)) !== file.sha256) throw new Error(`${id}: ${file.path} differs in commit ${hash}`);
    }
    await writeAtomic(lockFile(id), serializeLock({ ...lock, base: `${RAW_BASE}/${hash}/${prefix}` }));
  }
  return { hash, ids };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, ...rest] = process.argv.slice(2);
  const named = rest.filter((argument) => !argument.startsWith("--"));
  const ids = rest.includes("--all") ? templateIds() : named;
  if (mode === "pin") {
    const { hash, ids: pinned } = await pinLocks(named[0]);
    console.log(pinned.length ? `${pinned.join(", ")}: media is downloaded from commit ${hash}. Push it before releasing.` : "Every lock already names a commit.");
  } else if ((mode === "lock" || mode === "check") && ids.length) {
    const problems = [];
    for (const id of ids) {
      if (mode === "lock") {
        const lock = await writeLock(id);
        console.log(`${id}: ${lock.files.length} files, ${(total(lock.files) / 1e6).toFixed(1)} MB; essentials ${Math.round(total(lock.files.filter((file) => file.essential)) / 1024)} KB.`);
      }
      problems.push(...await checkMedia(id));
    }
    if (problems.length) {
      console.error(problems.join("\n"));
      process.exitCode = 1;
    }
  } else {
    console.error("Usage: node scripts/ui/media.mjs (lock <id...|--all> | check <id...|--all> | pin [commit])");
    process.exitCode = 2;
  }
}
