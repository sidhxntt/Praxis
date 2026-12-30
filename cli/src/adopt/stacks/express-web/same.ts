import { spawnSync } from "node:child_process";
import path from "node:path";
import { createPathMatcher, TreeFile } from "../../../lifecycle/tree";
import type { Finding } from "../../../verify/types";
import { git, readText } from "../../repository";
import { ADOPTION_FILE, finding } from "../../stack";
import { pagesOf, requestsOf } from "./frontend";
import { inside, screens } from "./project";
import type { ExpressWebState } from "./state";

/*
 * The frontend is what it was: the same files, but for the paths they are
 * imported by, the same pages and the same requests. No test looks at a
 * screen in an adoption, so its code must not change at all.
 */

interface Blob {
  hash: string;
  /** From the project's folder. */
  file: string;
}

const blobs = (root: string, commit: string): Blob[] =>
  git(root, "ls-tree", "-r", "-z", commit).output.split("\0").filter(Boolean).flatMap((line) => {
    const [, hash, file] = /^\d+ blob (\w+)\t([^]*)$/.exec(line) ?? [];
    return hash ? [{ hash, file }] : [];
  });

/** The contents of many blobs at once. */
function contentsOf(root: string, hashes: readonly string[]): Map<string, string> {
  const found = new Map<string, string>();
  const wanted = [...new Set(hashes)];
  if (wanted.length === 0) return found;
  const { stdout } = spawnSync("git", ["cat-file", "--batch"], { cwd: root, input: `${wanted.join("\n")}\n`, maxBuffer: 1024 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" } });
  for (let at = 0; at < (stdout?.length ?? 0);) {
    const end = stdout.indexOf(10, at);
    const [hash, , size] = stdout.subarray(at, end).toString("utf8").split(" ");
    if (size === undefined) break;
    found.set(hash, stdout.subarray(end + 1, end + 1 + Number(size)).toString("utf8"));
    at = end + 2 + Number(size);
  }
  return found;
}

const TEXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html|css|s[ac]ss|less|json|mdx?)$/;

/** Files about the frontend that say nothing of what it shows: notes, and what builds or deploys it, which may name a folder. */
const isBeside = (file: string) => /(?:^|\/)README\.md$|^[^/]*\.mdx?$|(?:^|\/)(?:[^/]*Dockerfile[^/]*|\.dockerignore|\.gitignore|\.env\.(?:example|sample|template)|Makefile|LICENSE[^/]*)$|(?:^|\/)\.(?:github|vscode|idea)\//.test(file);
/** Settings at the root of a package. */
const isSetting = (file: string) => /^(?:package\.json|[^/]*lock[^/]*|tsconfig[^/]*\.json|\.[^/]+|[^/]+\.config\.[cm]?[jt]s|components\.json|angular\.json)$/.test(file);

/** The text with the paths it imports by their last part: a file may import from another place, and nothing else of it may change. */
export function withoutPaths(file: string, text: string): string {
  const last = (specifier: string) => (/^(?:\.|\/|~|@\/|#)/.test(specifier) ? path.posix.basename(specifier).replace(/\.[cm]?[jt]sx?$/, "") : specifier);
  const all = text.replace(/\r\n/g, "\n")
    .replace(/(\bfrom\s+|\bimport\s+|\bimport\(\s*|\brequire\(\s*|@import\s+)(["'])([^"'\n]+)\2/g, (_all, before: string, quote: string, specifier: string) => `${before}${quote}${last(specifier)}${quote}`)
    .replace(/(<script\b[^>]*\bsrc=)(["'])([^"'\n]+)\2/g, (_all, before: string, quote: string, specifier: string) => `${before}${quote}${last(specifier)}${quote}`);
  // The settings also name files and folders as plain text.
  return isSetting(path.posix.basename(file)) ? all.replace(/(["'])(\.\.?\/[^"'\n]*)\1/g, (_all, quote: string, target: string) => `${quote}${path.posix.basename(target)}${quote}`) : all;
}

const SPECIFIER = /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|\brequire\(\s*|@import\s+|<script\b[^>]*\bsrc=)["']([^"'\n]+)["']/g;

/**
 * Two texts that differ only in the paths they import by, of a file that is
 * where it was: a path to another file of the folder is another file, whatever
 * its name. A path that leaves the folder, or an alias, may be written anew.
 */
export function sameTargets(name: string, old: string, now: string): boolean {
  const targets = (text: string) => [...text.matchAll(SPECIFIER)].map((match) => match[1]);
  const isPath = (specifier: string) => /^[./]/.test(specifier);
  const at = (specifier: string) => (specifier.startsWith("/") ? specifier.slice(1) : path.posix.join(path.posix.dirname(name), specifier)).replace(/\.[cm]?[jt]sx?$/, "");
  const [was, is] = [targets(old), targets(now)];
  return was.length !== is.length || was.every((specifier, index) => {
    const other = is[index];
    if (!isPath(specifier) || !isPath(other)) return true;
    return at(specifier) === at(other) || at(specifier).startsWith("../");
  });
}

interface Then {
  files: Blob[];
  /** Files the backend imports too: they may stay with it. */
  shared: Set<string>;
  /** Paths from the frontend's folder. */
  name(file: string): string;
}

/** The frontend's files at the commit the adoption started from. */
export function frontendBefore(root: string, state: ExpressWebState): Then {
  const all = blobs(root, state.startCommit);
  if (state.layout.install !== "one-package") {
    const folder = inside(state.frontend.folder);
    return { files: all.filter(({ file }) => file.startsWith(folder)), shared: new Set(), name: (file) => file.slice(folder.length) };
  }
  const read = all.filter(({ file }) => TEXT.test(file));
  const text = contentsOf(root, read.map(({ hash }) => hash));
  const { frontend, shared } = screens({
    files: new Map(read.map(({ file, hash }) => [file, text.get(hash) ?? ""])),
    tree: new Map(all.map(({ file }): [string, TreeFile] => [file, { contents: Buffer.alloc(0), executable: false }])),
  });
  return { files: all.filter(({ file }) => (frontend.has(file) && !isSetting(file)) || shared.includes(file)), shared: new Set(shared), name: (file) => file };
}

/** How many folders two paths share, counted from the file. */
function alike(left: string, right: string): number {
  const [a, b] = [left.split("/").reverse(), right.split("/").reverse()];
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1;
  return count;
}

const SHOWN = 12;
const list = (items: readonly string[]) => (items.length > 8 ? `${items.slice(0, 8).join(", ")} and ${items.length - 8} more` : items.join(", "));

/** What of the frontend is not what it was. `folder`: where it is now. */
export function frontendFindings(root: string, state: ExpressWebState, folder: string): Finding[] {
  const { accepted } = state.frontend;
  const used = new Set<string>();
  const isAccepted = (name: string, exact = false) => accepted.flatMap((item) => item.what).filter((what) => what === name || (!exact && !/^[A-Z]+ |^build$/.test(what) && createPathMatcher([what.replace(/^\//, "")])(name))).map((what) => used.add(what)).length > 0;

  const then = frontendBefore(root, state);
  const split = state.layout.install === "one-package";
  const at = inside(folder);
  // One package that is still one: nothing has moved, so the same files are the frontend's.
  const moved = !split || folder !== "";
  const own = new Set(then.files.map(({ file }) => file));
  const now = blobs(root, "HEAD").filter(({ file }) => (moved ? file.startsWith(at) : own.has(file))).map((blob) => ({ ...blob, name: moved ? blob.file.slice(at.length) : blob.file }));
  const texts = contentsOf(root, [...then.files, ...now].filter(({ file }) => TEXT.test(file)).map(({ hash }) => hash));
  const same = (old: Blob, blob: Blob) => {
    if (old.hash === blob.hash) return true;
    const [was, is] = [texts.get(old.hash) ?? "", texts.get(blob.hash) ?? ""];
    // Splitting one package may move its files; a folder that gets another name keeps them all.
    return TEXT.test(old.file) && withoutPaths(old.file, was) === withoutPaths(blob.file, is) && (split || sameTargets(then.name(old.file), was, is));
  };

  const findings: Finding[] = [];
  const restore = "Put it back as it was. The frontend's code is not part of the adoption: a change to it comes before or after, as a change of its own. One the person wants now, or that others merged meanwhile, goes under \"accepted\" of \"frontend\" in praxis.adoption.json, with the reason.";
  const left = new Set(now);
  for (const old of then.files) {
    const name = then.name(old.file);
    const candidates = split && moved
      ? [...left].filter((blob) => path.posix.basename(blob.name) === path.posix.basename(name)).sort((a, b) => alike(b.name, name) - alike(a.name, name))
      : [...left].filter((blob) => blob.name === name);
    const match = candidates.find((blob) => same(old, blob)) ?? candidates[0];
    if (match) left.delete(match);
    if (isBeside(name) || then.shared.has(old.file)) continue;
    if (!match) {
      if (!isAccepted(name)) findings.push(finding("frontend-changed", `${old.file} of the frontend is gone.`, `${restore} git show ${state.startCommit.slice(0, 12)}:./${old.file} prints it.`, null));
    } else if (!same(old, match) && !isAccepted(match.name) && !isAccepted(name)) {
      findings.push(finding("frontend-changed", `This file of the frontend is not what it was${old.file === match.file ? "" : ` as ${old.file}`}.`, `${restore} git show ${state.startCommit.slice(0, 12)}:./${old.file} prints it.`, match.file, firstDifference(old.file, texts.get(old.hash), texts.get(match.hash))));
    }
  }
  for (const blob of left) {
    if (isBeside(blob.name) || (split && isSetting(blob.name)) || isAccepted(blob.name)) continue;
    findings.push(finding("frontend-changed", "This file of the frontend was not there.", `Take it out. ${restore}`, blob.file));
  }

  // A long list of files says the same as a short one.
  if (findings.length > SHOWN) findings.splice(SHOWN, findings.length, finding("frontend-changed", `${findings.length - SHOWN} more files of the frontend are not what they were.`, restore));

  const code = (files: ReadonlyArray<{ hash: string; name: string }>) => new Map(files.filter(({ name, hash }) => TEXT.test(name) && texts.has(hash)).map(({ name, hash }) => [name, texts.get(hash)!]));
  const old = code(then.files.map((blob) => ({ ...blob, name: then.name(blob.file) })));
  const current = code([...now]);
  const changed = (what: string, was: string[], is: string[]) => {
    const gone = was.filter((item) => !is.includes(item) && !isAccepted(item, true));
    const added = is.filter((item) => !was.includes(item) && !isAccepted(item, true));
    if (gone.length || added.length) findings.push(finding(`frontend-${what}`, `The frontend's ${what} are not what they were.${gone.length ? ` Gone: ${list(gone)}.` : ""}${added.length ? ` New: ${list(added)}.` : ""}`, restore));
  };
  // Pages that are files are read from the folder the framework looks in, which is the root of its package.
  changed("pages", pagesOf(rooted(old), state.frontend.framework), pagesOf(rooted(current), state.frontend.framework));
  changed("requests", requestsOf([...old]), requestsOf([...current]));

  const idle = accepted.filter((item) => item.what.some((what) => what !== "build" && !used.has(what)));
  if (idle.length) findings.push(finding("accepted-unused", `"accepted" of "frontend" has something that did not change: ${idle.flatMap((item) => item.what.filter((what) => what !== "build" && !used.has(what))).join(", ")}.`, "Take it out, or write it as the finding does.", ADOPTION_FILE));
  return findings;
}

/** The files with the folder of index.html as their root, where that is not the package's. */
function rooted(files: ReadonlyMap<string, string>): Map<string, string> {
  const page = [...files.keys()].filter((file) => /(?:^|\/)index\.html$/.test(file) && !/(?:^|\/)public\//.test(file)).sort((a, b) => a.length - b.length)[0];
  const root = page ? page.slice(0, -"index.html".length) : "";
  return new Map([...files].map(([file, text]) => [file.startsWith(root) ? file.slice(root.length) : file, text]));
}

function firstDifference(file: string, old: string | undefined, now: string | undefined): number | null {
  if (old === undefined || now === undefined) return null;
  const [a, b] = [withoutPaths(file, old).split("\n"), withoutPaths(file, now).split("\n")];
  const line = b.findIndex((text, index) => text !== a[index]);
  return line === -1 ? b.length : line + 1;
}

/** The accepted changes that the decision record does not have, once there is one. */
export function undecidedFrontend(root: string, state: ExpressWebState): Finding[] {
  if (state.frontend.accepted.length === 0) return [];
  const files = git(root, "ls-files", "-z", "--", "docs/decisions").output.split("\0").filter((file) => file.endsWith("-adopt-praxis.md"));
  const text = files.map((file) => readText(path.join(root, file)) ?? "").join("\n");
  const missing = state.frontend.accepted.filter((item) => item.what.some((what) => !text.includes(`\`${what}\``)));
  return missing.length ? [finding("accepted-undecided", "The adoption's decision record does not have every change of the frontend that was accepted.", `Add under "Decision":\n${missing.map((item) => `- ${acceptedLine(item)}`).join("\n")}`, files[0] ?? "docs/decisions")] : [];
}

export const acceptedLine = ({ what, reason }: ExpressWebState["frontend"]["accepted"][number]): string => `The frontend changed in ${what.map((item) => `\`${item}\``).join(", ")}, as the person wanted: ${reason}`;
