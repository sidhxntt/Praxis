/**
 * The path globs the architecture record uses, and their translation to
 * regular expressions. One translation serves Praxis's own checks and the
 * generated enforcement configs, so both read a glob the same way.
 *
 * Paths are POSIX and relative (no leading "./" or "/").
 *
 * - `**` matches any number of whole path segments, including none:
 *   `src/platform/**` matches `src/platform` and everything below it.
 * - `*` matches within one segment: `src/modules/*` matches `src/modules/orders`.
 * - `?` matches one character within a segment.
 * - Everything else is literal.
 */

const SPECIAL = /[.+^${}()|[\]\\]/g;

/** Regular-expression source (anchored) for one glob. */
export function globSource(glob: string): string {
  const segments = normalizePath(glob).split("/");
  let source = "";
  segments.forEach((segment, index) => {
    const first = index === 0;
    const last = index === segments.length - 1;
    if (segment === "**") {
      // `a/**` → a, a/…   `**/b` → b, …/b   `a/**/b` → a/b, a/…/b
      if (first && last) source += ".*";
      else if (last) source += "(?:/.*|)";
      else if (first) source += "(?:.*/|)";
      else source += "(?:/.*|)/";
      return;
    }
    const previousWasGlobstar = index > 0 && segments[index - 1] === "**";
    if (!first && !previousWasGlobstar) source += "/";
    if (segment === "*") {
      source += "[^/]+";
      return;
    }
    source += segment
      .replace(SPECIAL, "\\$&")
      .replace(/\*/g, "[^/]*")
      .replace(/\?/g, "[^/]");
  });
  return `^${source}$`;
}

const cache = new Map<string, RegExp>();

export function globToRegExp(glob: string): RegExp {
  let pattern = cache.get(glob);
  if (!pattern) {
    pattern = new RegExp(globSource(glob));
    cache.set(glob, pattern);
  }
  return pattern;
}

export function matchesGlob(path: string, glob: string): boolean {
  return globToRegExp(glob).test(normalizePath(path));
}

export function matchesAnyGlob(path: string, globs: readonly string[]): boolean {
  const normalized = normalizePath(path);
  return globs.some((glob) => globToRegExp(glob).test(normalized));
}

/** One regular-expression source that matches any of the globs. */
export function unionSource(globs: readonly string[]): string {
  if (globs.length === 1) return globSource(globs[0]);
  return `(?:${globs.map((glob) => globSource(glob)).join("|")})`;
}

/** Forward slashes, no leading "./" or "/", no trailing "/". */
export function normalizePath(path: string): string {
  let result = path.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  while (result.startsWith("./")) result = result.slice(2);
  result = result.replace(/^\/+/, "");
  if (result.length > 1) result = result.replace(/\/+$/, "");
  return result === "." ? "" : result;
}

/** Joins a directory ("" for the project root) and a relative path. */
export function joinRoot(root: string, path: string): string {
  const directory = normalizePath(root);
  const rest = normalizePath(path);
  if (!directory) return rest;
  if (!rest) return directory;
  return `${directory}/${rest}`;
}

/**
 * The path relative to `root`, or undefined when the path is not inside it.
 * A root of "" contains every path.
 */
export function relativeToRoot(root: string, path: string): string | undefined {
  const directory = normalizePath(root);
  const target = normalizePath(path);
  if (!directory) return target;
  if (target === directory) return "";
  return target.startsWith(`${directory}/`) ? target.slice(directory.length + 1) : undefined;
}
