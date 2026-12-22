// The per-arm adapter: the few facts the grader cannot discover on its own
// (where the Dockerfile is, the port, which env the app needs, how migrations
// run, the health URLs). Everything else is observed.

import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const MIGRATE_MODES = new Set(["image-target", "app-image"]);

export function loadAdapter(path) {
  const adapter = JSON.parse(readFileSync(path, "utf8"));
  const problems = validateAdapter(adapter);
  if (problems.length > 0) throw new Error(`Adapter ${path} is invalid:\n- ${problems.join("\n- ")}`);
  return normaliseAdapter(adapter);
}

export function validateAdapter(adapter) {
  const problems = [];
  if (!adapter || typeof adapter !== "object") return ["the adapter must be a JSON object"];
  if (typeof adapter.name !== "string" || !/^[a-z0-9][a-z0-9.-]*$/.test(adapter.name)) problems.push("name: lowercase letters, digits, dots and dashes");
  if (!Number.isInteger(adapter.app?.port)) problems.push("app.port: the port the container listens on");
  if (typeof adapter.http?.live !== "string" || !adapter.http.live.startsWith("/")) problems.push("http.live: a path such as /health");
  if (typeof adapter.http?.post !== "string" || !adapter.http.post.startsWith("/")) problems.push("http.post: a path that accepts a JSON POST (used for the slow and oversized requests)");
  if (adapter.http?.ready !== undefined && adapter.http.ready !== null && !String(adapter.http.ready).startsWith("/")) problems.push("http.ready: a path or null");
  if (adapter.database !== null && adapter.database !== undefined && adapter.database.kind !== "postgres") problems.push("database: null or { kind: \"postgres\" }");
  if (adapter.migrate && !MIGRATE_MODES.has(adapter.migrate.mode)) problems.push(`migrate.mode: one of ${[...MIGRATE_MODES].join(", ")}`);
  if (adapter.migrate?.mode === "image-target" && typeof adapter.migrate.target !== "string") problems.push("migrate.target: the Dockerfile target that applies migrations");
  if (adapter.migrate?.mode === "app-image" && !Array.isArray(adapter.migrate.command)) problems.push("migrate.command: the command (array) run in the app image");
  if (adapter.migrate && !adapter.database) problems.push("migrate needs database");
  if (adapter.passwords && (typeof adapter.passwords.register?.path !== "string" || typeof adapter.passwords.hashQuery !== "string")) problems.push("passwords: { register: { path, body }, hashQuery }");
  return problems;
}

function normaliseAdapter(adapter) {
  return {
    name: adapter.name,
    description: adapter.description ?? "",
    provenance: adapter.provenance ?? {},
    image: { dockerfile: adapter.image?.dockerfile ?? "Dockerfile", context: adapter.image?.context ?? ".", target: adapter.image?.target ?? null },
    app: { port: adapter.app.port, env: adapter.app.env ?? {}, startTimeoutSeconds: adapter.app.startTimeoutSeconds ?? 90 },
    database: adapter.database ?? null,
    migrate: adapter.migrate ?? null,
    http: { live: adapter.http.live, ready: adapter.http.ready ?? null, post: adapter.http.post },
    passwords: adapter.passwords ?? null,
    ci: { emulate: adapter.ci?.emulate ?? {} },
  };
}

/** Values the grader generates per run; none of them is ever written to the results. */
export function runValues({ databaseUrl }) {
  return {
    databaseUrl,
    secret: randomBytes(24).toString("hex"),
    email: `probe-${randomBytes(4).toString("hex")}@example.com`,
    password: `Pw-${randomBytes(9).toString("base64url")}`,
  };
}

/** Fills {{placeholders}} in strings, arrays and objects. */
export function fill(value, values) {
  if (typeof value === "string") return value.replace(/\{\{(\w+)\}\}/g, (whole, key) => (key in values ? values[key] : whole));
  if (Array.isArray(value)) return value.map((item) => fill(item, values));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fill(item, values)]));
  return value;
}
