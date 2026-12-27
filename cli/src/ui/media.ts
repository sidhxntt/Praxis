import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

/**
 * The film and sharp pictures of the landing-page templates.
 *
 * They are not in the npm package (one template's media is 4 to 35 MB). Each
 * template's media.lock.json lists its files with their SHA-256 and the one
 * address they are downloaded from; the small "essentials" (the stills the page
 * needs to be complete) are in the package. The gallery's live previews ask for
 * the rest through readMedia, which answers from the package, then from a
 * per-user cache, then from the lock's address, and never returns bytes that do
 * not match the lock.
 */

export interface MediaFile {
  /** Relative to the template's media folder, with forward slashes. */
  path: string;
  size: number;
  sha256: string;
  /** In the npm package and in every generated project from the start. */
  essential?: true;
}

export interface MediaLock {
  version: 1;
  template: string;
  /** Where the files are downloaded from; it names a commit. Null until `ui:media -- pin` records one. */
  base: string | null;
  files: MediaFile[];
}

export class MediaUnavailableError extends Error {}

export async function loadMediaLock(templatesRoot: string, template: string): Promise<MediaLock | undefined> {
  try {
    return JSON.parse(await readFile(path.join(templatesRoot, `ui.${template}`, "media.lock.json"), "utf8")) as MediaLock;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/** Where downloaded media is kept between runs. PRAXIS_CACHE_DIR replaces it. */
export function mediaCacheRoot(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.PRAXIS_CACHE_DIR
    ?? (process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Caches", "praxis")
      : process.platform === "win32"
        ? path.join(env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "praxis", "Cache")
        : path.join(env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"), "praxis"));
  return path.join(base, "templates-media");
}

/** PRAXIS_MEDIA_BASE (a folder or URL holding <template>/<file>), else the lock's address. */
export function mediaSource(lock: MediaLock, env: NodeJS.ProcessEnv = process.env): string | null {
  const override = env.PRAXIS_MEDIA_BASE;
  if (!override) return lock.base;
  return isUrl(override)
    ? `${override.replace(/\/+$/, "")}/${lock.template}/`
    : path.resolve(override, lock.template);
}

export function matchesLock(file: MediaFile, bytes: Buffer): boolean {
  return bytes.length === file.size && createHash("sha256").update(bytes).digest("hex") === file.sha256;
}

const downloads = new Map<string, Promise<Buffer>>();

/** One file's verified bytes. Throws MediaUnavailableError when it cannot be had now. */
export async function readMedia(
  templatesRoot: string,
  lock: MediaLock,
  file: MediaFile,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Buffer> {
  const cached = path.join(mediaCacheRoot(env), file.sha256.slice(0, 2), file.sha256);
  const packaged = path.join(templatesRoot, `ui.${lock.template}`, "files", "shared", "public", "templates-media", lock.template, file.path);
  for (const candidate of file.essential ? [packaged, cached] : [cached]) {
    const bytes = await readFile(candidate).catch(() => undefined);
    if (bytes && matchesLock(file, bytes)) return bytes;
  }
  const source = mediaSource(lock, env);
  if (!source) throw new MediaUnavailableError(`${lock.template}: media.lock.json names no address`);
  const key = `${source}\0${file.path}\0${file.sha256}`;
  let download = downloads.get(key);
  if (!download) {
    download = fetchMedia(source, file, isUrl(source) ? cached : undefined).finally(() => downloads.delete(key));
    downloads.set(key, download);
  }
  return download;
}

async function fetchMedia(source: string, file: MediaFile, cached: string | undefined): Promise<Buffer> {
  let bytes: Buffer;
  try {
    bytes = isUrl(source) ? await request(source, file) : await readFile(path.join(source, file.path));
  } catch (error) {
    throw new MediaUnavailableError(`${file.path}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!matchesLock(file, bytes)) throw new MediaUnavailableError(`${file.path} does not match media.lock.json`);
  if (cached) await store(cached, bytes).catch(() => undefined); // a read-only home folder only costs the cache
  return bytes;
}

async function request(source: string, file: MediaFile): Promise<Buffer> {
  const response = await fetch(source + file.path.split("/").map(encodeURIComponent).join("/"), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function store(destination: string, bytes: Buffer): Promise<void> {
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

function isUrl(value: string): boolean {
  return /^https?:\/\//.test(value);
}
