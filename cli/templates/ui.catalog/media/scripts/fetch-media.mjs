#!/usr/bin/env node
// Downloads the landing page's film and sharp pictures into public/.
//
//   node scripts/fetch-media.mjs            download what is missing
//   node scripts/fetch-media.mjs --strict   the same, but exit 1 when anything is still missing
//
// media.lock.json lists every file with its size and SHA-256, and the one
// address they come from (it names a commit, so it can never change). `dev` and
// `build` run this first; when everything is there it only checks the files.
// Each download is verified before it is put in place, so a half-finished or
// altered file is never served. Without a network it says so and exits 0: the
// page then shows its stills, which are committed with the project.
//
// PRAXIS_MEDIA_BASE replaces the address: a folder or URL that holds
// <template>/<file> (a mirror, or a copy on a machine without internet).
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AT_ONCE = 8;
const TRIES = 3;
const TIMEOUT_MS = 30_000;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lock = JSON.parse(await readFile(path.join(root, "media.lock.json"), "utf8"));
const target = path.join(root, "public", "templates-media", lock.template);
const strict = process.argv.includes("--strict");

/** The folder or URL to read from, ending in the template's own folder; null when none is known. */
function source() {
  const override = process.env.PRAXIS_MEDIA_BASE;
  if (!override) return lock.base;
  return /^https?:\/\//.test(override)
    ? `${override.replace(/\/+$/, "")}/${lock.template}/`
    : path.resolve(override, lock.template);
}

const matches = (file, bytes) =>
  bytes.length === file.size && createHash("sha256").update(bytes).digest("hex") === file.sha256;

async function isPresent(file) {
  try {
    return matches(file, await readFile(path.join(target, file.path)));
  } catch {
    return false;
  }
}

async function read(base, file) {
  if (!/^https?:\/\//.test(base)) return readFile(path.join(base, file.path));
  const url = base + file.path.split("/").map(encodeURIComponent).join("/");
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
    }
  }
}

async function download(base, file) {
  const bytes = await read(base, file);
  if (!matches(file, bytes)) throw new Error(`${file.path} does not match media.lock.json`);
  const destination = path.join(target, file.path);
  const partial = `${destination}.${randomBytes(6).toString("hex")}.part`;
  await mkdir(path.dirname(destination), { recursive: true });
  try {
    await writeFile(partial, bytes);
    await rename(partial, destination);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

const present = await Promise.all(lock.files.map(isPresent));
const missing = lock.files.filter((_, index) => !present[index]);
if (missing.length > 0) {
  const base = source();
  const queue = [...missing];
  let failure = base ? undefined : new Error("media.lock.json names no address");
  let done = 0;
  const worker = async () => {
    // The first file that cannot be had stops the rest: offline, one wait is enough.
    while (queue.length > 0 && !failure) {
      try {
        await download(base, queue.shift());
        done += 1;
      } catch (error) {
        failure ??= error;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  if (failure) {
    const reason = failure.cause?.code ?? failure.message;
    console.warn(`Landing page media: ${missing.length - done} of ${lock.files.length} files not downloaded (${reason}). The page shows stills; run "node scripts/fetch-media.mjs" to try again.`);
    if (strict) process.exitCode = 1;
  } else {
    const megabytes = missing.reduce((sum, file) => sum + file.size, 0) / 1_000_000;
    console.log(`Landing page media: ${done} files downloaded (${megabytes.toFixed(1)} MB).`);
  }
}
