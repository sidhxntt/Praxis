// The public settings this frontend's build inlines into the browser bundle,
// checked when it builds (next.config.mjs, vite.config or astro.config).
//
// Every key in .env.example is required, except the OPTIONAL_KEYS below. A
// key whose name ends in _URL must be an http(s) URL. A missing, blank or
// malformed value stops the build with the key's name, so no deploy ships a
// bundle that points at nothing. Set the values where the build runs: the
// host's environment settings (Vercel, Netlify), the Docker build arguments,
// or a .env / .env.production.local file next to this one.
//
// These values end up in the browser by design. Never give a secret a
// NEXT_PUBLIC_, VITE_ or PUBLIC_ name.
//
// `node public-env.mjs example` prints .env lines for a check build (the
// generated CI writes them to .env.production.local): each key with its
// .env.example value, or a placeholder where that value is blank. Never
// deploy a build made from them.
import { readFileSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

const EXAMPLE = fileURLToPath(new URL("./.env.example", import.meta.url));

/**
 * Keys .env.example lists that a build does not require (checked as URLs when set).
 * API_INTERNAL_URL is Next.js's server-side address of the API (docker-compose.yml sets it);
 * requests fall back to NEXT_PUBLIC_API_URL without it.
 */
export const OPTIONAL_KEYS = ["NEXT_PUBLIC_APP_URL", "VITE_APP_URL", "PUBLIC_APP_URL", "API_INTERNAL_URL"];

export class PublicEnvError extends Error {
  /** @param {{ key: string, problem: string }[]} problems */
  constructor(problems) {
    super(
      [
        `The build needs ${problems.length === 1 ? "a public setting" : "public settings"} that ${problems.length === 1 ? "is" : "are"} missing or invalid:`,
        ...problems.map(({ key, problem }) => `  ${key} ${problem}`),
        "Set each one in the build's environment (the host's settings, the Docker build arguments,",
        "or .env / .env.production.local). .env.example lists every public setting the build needs.",
      ].join("\n"),
    );
    this.name = "PublicEnvError";
    this.keys = problems.map(({ key }) => key);
  }
}

/**
 * The keys and values .env.example lists, in file order.
 * @param {string} [file]
 * @returns {Map<string, string>}
 */
export function readExample(file = EXAMPLE) {
  let contents;
  try {
    contents = readFileSync(file, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return new Map();
    throw error;
  }
  const entries = new Map();
  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (match) entries.set(match[1], exampleValue(match[2]));
  }
  return entries;
}

/**
 * A .env value without its quotes or a trailing comment: `"" # note` is empty.
 * @param {string} raw
 */
function exampleValue(raw) {
  const value = raw.trim();
  const quoted = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(value);
  if (quoted) return quoted[2];
  return value.replace(/\s+#.*$/, "");
}

/** @param {string} value */
function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * What is wrong with the public settings in `env`; empty when the build may go on.
 * @param {Record<string, string | undefined>} env
 * @param {string} [file] the .env.example to read the keys from
 * @returns {{ key: string, problem: string }[]}
 */
export function checkPublicEnv(env, file = EXAMPLE) {
  const problems = [];
  for (const key of readExample(file).keys()) {
    const value = env[key]?.trim();
    if (!value) {
      if (!OPTIONAL_KEYS.includes(key)) problems.push({ key, problem: "is not set" });
    } else if (key.endsWith("_URL") && !isHttpUrl(value)) {
      problems.push({ key, problem: `must be an http(s) URL, not "${value}"` });
    }
  }
  return problems;
}

/**
 * Stops the build when a public setting is missing or invalid.
 * @param {Record<string, string | undefined>} env
 * @param {string} [file]
 */
export function assertPublicEnv(env, file = EXAMPLE) {
  const problems = checkPublicEnv(env, file);
  if (problems.length > 0) throw new PublicEnvError(problems);
}

/**
 * The Vite plugin (Vite, Vue and Astro builds): checks the env Vite loaded
 * for the build's mode (.env files and the environment). Dev servers and
 * tests are not checked.
 * @returns {import("vite").Plugin}
 */
export function publicEnv() {
  return {
    name: "praxis:public-env",
    apply: "build",
    configResolved(config) {
      assertPublicEnv(config.env);
    },
  };
}

/**
 * .env lines for a check build: .env.example's value, or a placeholder where
 * it is blank (an optional key left blank stays out).
 * @param {string} [file]
 */
export function exampleEnv(file = EXAMPLE) {
  return [...readExample(file)]
    .filter(([key, value]) => value || !OPTIONAL_KEYS.includes(key))
    .map(([key, value]) => `${key}=${value || (key.endsWith("_URL") ? "https://placeholder.invalid" : "placeholder")}`)
    .join("\n");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === "example") {
    process.stdout.write(`${exampleEnv()}\n`);
  } else {
    process.stderr.write("Usage: node public-env.mjs example   (prints .env lines for a check build)\n");
    process.exitCode = 2;
  }
}
