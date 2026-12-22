import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FrameworkRewrites } from "./framework";
import { readTree, Tree, TreeFile } from "./tree";

/**
 * praxis.fingerprints.json records the SHA-256 of every file as Praxis wrote
 * it. With it, doctor and diff tell three things apart even when another
 * Praxis version runs them: what the project changed (its file differs from
 * the fingerprint), what the templates changed since (today's file differs
 * from the fingerprint: an upgrade is available), and real defects.
 *
 * praxis.config.json carries "fingerprints": "sha256:<hex>" of this file, so
 * a fingerprint file that was edited by hand or belongs to another record is
 * not trusted.
 *
 * Each digest is written as "sha256:<hex>". Files written before 2.0 hold the
 * bare hex, which secret scanners' generic API-key rules (gitleaks's
 * generic-api-key, with its default rules) report as a key next to a path such
 * as "src/http/middleware/auth.ts". Both forms are read; doctor --fix rewrites
 * the old one.
 */
export const FINGERPRINTS_FILE = "praxis.fingerprints.json";
const RECORD_FILE = "praxis.config.json";

const COMMENT =
  "Written by Praxis: the SHA-256 of every file as Praxis wrote it, so praxiflow doctor and diff can tell your edits from template changes in other Praxis versions. praxiflow add and praxiflow doctor --fix keep it up to date; do not edit it by hand. A null entry is a file that existed when the fingerprints were first recorded for an older project, with unknown origin.";

export interface Fingerprints {
  /** The Praxis version whose foundation the fingerprints describe. */
  praxisVersion: string;
  /** Project-relative path to the SHA-256 (hex) of its contents, or null when unknown. */
  files: Record<string, string | null>;
  /** Read from a file that stores bare hex digests (before 2.0); writing it again uses "sha256:<hex>". */
  legacyFormat?: boolean;
}

/** How a digest is written in the file: prefixed, so it does not look like an API key to generic secret rules. */
const DIGEST_PREFIX = "sha256:";
const DIGEST = /^(sha256:)?([0-9a-f]{64})$/;

/** Files that are provenance, not foundation: they are never fingerprinted. */
export function isProvenanceFile(file: string): boolean {
  return file === RECORD_FILE || file === FINGERPRINTS_FILE;
}

export function sha256(contents: Buffer | string): string {
  return createHash("sha256").update(contents).digest("hex");
}

/** Fingerprints of every file in a tree, except the provenance files. */
export function fingerprintTree(tree: Tree): Record<string, string> {
  const files: Record<string, string> = {};
  for (const file of [...tree.keys()].sort()) {
    if (isProvenanceFile(file)) continue;
    files[file] = sha256(tree.get(file)!.contents);
  }
  return files;
}

/** The file's text: keys sorted, so the same fingerprints always give the same bytes. */
export function serializeFingerprints(fingerprints: Fingerprints): string {
  const files: Record<string, string | null> = {};
  for (const file of Object.keys(fingerprints.files).sort()) {
    const digest = fingerprints.files[file];
    files[file] = digest === null ? null : `${DIGEST_PREFIX}${digest.replace(DIGEST, "$2")}`;
  }
  return `${JSON.stringify({ $comment: COMMENT, praxisVersion: fingerprints.praxisVersion, files }, null, 2)}\n`;
}

/** The value praxis.config.json records for a fingerprint file's text. */
export function fingerprintsDigest(text: string | Buffer): string {
  return `sha256:${sha256(text)}`;
}

/**
 * Fingerprints the project folder `directory` (a staging folder before its
 * rename, or a composed foundation), writes praxis.fingerprints.json and
 * records its digest in praxis.config.json.
 */
export async function writeFingerprints(directory: string, praxisVersion: string): Promise<void> {
  const text = serializeFingerprints({ praxisVersion, files: fingerprintTree(await readTree(directory)) });
  await writeFile(path.join(directory, FINGERPRINTS_FILE), text);
  const recordPath = path.join(directory, RECORD_FILE);
  const record = JSON.parse(await readFile(recordPath, "utf8")) as Record<string, unknown>;
  record.fingerprints = fingerprintsDigest(text);
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
}

export type FingerprintState =
  | { status: "valid"; fingerprints: Fingerprints }
  | { status: "missing" }
  | { status: "invalid"; reason: string };

/** Reads and checks the project's fingerprints against its record. */
export async function readFingerprints(root: string, record: Record<string, unknown>): Promise<FingerprintState> {
  let text: Buffer;
  try {
    text = await readFile(path.join(root, FINGERPRINTS_FILE));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return record.fingerprints === undefined
      ? { status: "missing" }
      : { status: "invalid", reason: `${RECORD_FILE} records fingerprints, but ${FINGERPRINTS_FILE} is missing` };
  }
  if (record.fingerprints === undefined) {
    return { status: "invalid", reason: `${RECORD_FILE} does not record the digest of ${FINGERPRINTS_FILE}` };
  }
  if (fingerprintsDigest(text) !== record.fingerprints) {
    return {
      status: "invalid",
      reason: `${FINGERPRINTS_FILE} does not match the digest in ${RECORD_FILE}: it was edited, or comes from another version of the record (for example after a merge)`,
    };
  }
  try {
    const parsed = JSON.parse(text.toString("utf8")) as Partial<Fingerprints>;
    const files = parsed.files;
    if (
      typeof parsed.praxisVersion !== "string"
      || !files || typeof files !== "object" || Array.isArray(files)
      || Object.values(files).some((value) => value !== null && (typeof value !== "string" || !DIGEST.test(value)))
    ) {
      return { status: "invalid", reason: `${FINGERPRINTS_FILE} is not in the format Praxis writes` };
    }
    // Kept in memory as bare hex, the form sha256() returns.
    const digests: Record<string, string | null> = {};
    let legacyFormat = false;
    for (const [file, value] of Object.entries(files)) {
      if (value === null) {
        digests[file] = null;
        continue;
      }
      const match = DIGEST.exec(value)!;
      if (!match[1]) legacyFormat = true;
      digests[file] = match[2];
    }
    return {
      status: "valid",
      fingerprints: { praxisVersion: parsed.praxisVersion, files: digests, ...(legacyFormat ? { legacyFormat } : {}) },
    };
  } catch {
    return { status: "invalid", reason: `${FINGERPRINTS_FILE} is not valid JSON` };
  }
}

export interface FileState {
  /** The project changed, added or deleted it since Praxis wrote it. */
  edited: boolean;
  /** Today's templates write it differently from what Praxis wrote: an upgrade is available. */
  drift: boolean;
  /** Present when fingerprints were first recorded for an older project; what Praxis wrote is unknown. */
  unknown: boolean;
}

/**
 * Where a file stands, from the project's copy (`ours`), today's foundation
 * (`today`) and the recorded fingerprints. Framework rewrites are honoured: a
 * file that differs from today's foundation only in what a framework owns is
 * neither edited nor drifted, and a framework file that is missing is not a
 * deletion.
 */
export function classifyFile(
  file: string,
  ours: TreeFile | undefined,
  today: TreeFile | undefined,
  fingerprints: Fingerprints,
  rewrites: FrameworkRewrites,
): FileState {
  const settled = { edited: false, drift: false, unknown: false };
  if (rewrites.same(file, ours, today)) return settled;
  if (rewrites.owns(file)) return settled;
  if (!Object.prototype.hasOwnProperty.call(fingerprints.files, file)) {
    // Praxis did not write it for this project: the project added it, or
    // today's templates write a file the project's version did not.
    return { edited: ours !== undefined, drift: today !== undefined, unknown: false };
  }
  const recorded = fingerprints.files[file];
  const drift = recorded !== null && (today ? sha256(today.contents) : undefined) !== recorded;
  if (!ours) return { edited: !rewrites.mayBeAbsent(file), drift, unknown: false };
  if (recorded === null) return { edited: false, drift: false, unknown: true };
  return { edited: sha256(ours.contents) !== recorded, drift, unknown: false };
}
