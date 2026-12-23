import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/*
 * The language-neutral capability specs (spec section 7.2).
 *
 * Each of the 29 capabilities has one JSON file in
 * cli/scripts/runtime/capabilities/specs/<capability>.json: the backing
 * services it needs, the environment it requires, and an ordered list of
 * probes. The same file drives Praxis's runtime harness
 * (cli/scripts/runtime/capabilities/runner.mjs, every stack, real services)
 * and `praxiflow verify`'s runtime phase (the probes it can run against a
 * project's Compose stack). The format is described in
 * cli/scripts/runtime/capabilities/README.md.
 *
 * This module holds what both share: loading and validating the specs,
 * choosing the probes that apply to a stack, expanding `{...}` references,
 * matching JSON and header patterns, and running a spec's probes in order
 * with an executor per probe kind. Nothing here starts a service.
 */

export const SPEC_STACKS = ["express", "django", "gin", "supabase"] as const;
export type SpecStack = (typeof SPEC_STACKS)[number];

/**
 * The server stacks: a probe without `stacks` runs on each of them. A
 * serverless platform reaches a capability through its own services (the
 * Data API, Storage, Realtime, pg_cron), so it runs only the probes that
 * name it in `stacks`.
 */
export const SERVER_SPEC_STACKS: readonly SpecStack[] = ["express", "django", "gin"];

export const SPEC_CONTEXTS = ["host", "compose", "static"] as const;
/** host: the API and its processes run on the host against harness services; compose: the project's own Compose stack; static: the generated files only. */
export type SpecContext = (typeof SPEC_CONTEXTS)[number];

export const PROBE_KINDS = [
  "http",
  "program",
  "websocket",
  "service",
  "log",
  "sql",
  "command",
  "file",
  "infra",
  "compose-run",
  "service-log",
  // Convex (cli/scripts/runtime/capabilities/platforms/convex/): a function run
  // on the local backend (npx convex run), and a live query that must receive
  // the change a second function makes (npx convex run --watch).
  "convex-run",
  "convex-subscribe",
] as const;
export type ProbeKind = (typeof PROBE_KINDS)[number];

export const INFRA_CHECKS = ["kubeconform", "checkov-kubernetes", "terraform", "tflint", "checkov-terraform", "checkov-project"] as const;
export type InfraCheck = (typeof INFRA_CHECKS)[number];

export interface ProbeRetry {
  attempts: number;
  delayMs: number;
}

export interface ProbeExpect {
  /** One status or any of several. */
  status?: number | number[];
  /** A pattern the JSON body (or a program's result) must match; see matchPattern. */
  json?: unknown;
  /** Response headers (lower-case names) and the pattern each must match ("$absent" when it must be missing). */
  headers?: Record<string, unknown>;
  /** Text the body, log or output must contain / must not contain. */
  contains?: string[];
  notContains?: string[];
  /** A command's exit code. */
  exitCode?: number;
  /** A SQL query's first column of its first row, as text. */
  equals?: string;
}

export interface Probe {
  /** Unique within the spec. */
  id: string;
  /** What the probe proves, as one short sentence. */
  title: string;
  kind: ProbeKind;
  /** Only these stacks run it; every server stack (SERVER_SPEC_STACKS) when left out. */
  stacks?: SpecStack[];
  /** Stacks where the behaviour is not built yet: the probe is reported as pending there, with the reason. */
  pending?: Partial<Record<SpecStack, string>>;
  /** Only for projects whose Terraform targets one of these clouds. */
  clouds?: string[];
  retry?: ProbeRetry;
  /** Values to remember for later probes: name -> "json.path", "header:<name>", "status" or "output". */
  save?: Record<string, string>;
  /**
   * Earlier probes (ids) whose effect this one checks, when it reads no value
   * they saved: where one of them does not run, this one does not either.
   */
  after?: string[];
  expect?: ProbeExpect;

  // http
  /** "api" (default), or "<compose service>:<container port>" in the compose context, or "service:<harness service>[.<extra>]". */
  target?: string;
  method?: string;
  path?: string;
  headers?: Record<string, string>;
  /** A JSON request body. */
  json?: unknown;
  /** Follow redirects (default: no, so a 3xx is asserted as such). */
  followRedirects?: boolean;

  // program / command
  /** A program the stack adapter implements; it prints one line `PRAXIS_PROBE <json>`. */
  program?: string;
  /** A project command the stack adapter knows (seed). */
  command?: string;
  env?: Record<string, string>;

  // websocket
  origin?: string;
  /** "refused": the handshake must fail; "broadcast": a second client receives what the first sends. */
  mode?: "refused" | "broadcast";
  send?: string;

  // service
  service?: string;
  action?: "stop" | "start";

  // log
  /** Which process's log: "api" (default). */
  source?: string;
  /** A JSON pattern a structured log line must match. */
  match?: unknown;
  /** A JSON Schema in the generated project the matching line must satisfy (required keys, const, enum, type). */
  schema?: string;

  // sql
  query?: string;

  // file
  file?: string;
  exists?: boolean;
  /** Text the file must contain. */
  contains?: string[];
  /** Regular expressions the file must match; the first one's groups can be saved as "match.<n>". */
  matches?: string[];
  /** Per-cloud contains/matches, for Terraform files that differ by cloud. */
  byCloud?: Record<string, { contains?: string[]; matches?: string[] }>;

  // infra
  check?: InfraCheck;

  // compose-run
  environment?: Record<string, string>;

  // convex-run, convex-subscribe
  /** The Convex function, as npx convex run names it: "notes/mutations:create". */
  function?: string;
  /** Its arguments (an object). */
  args?: Record<string, unknown>;
  /** The user identity it runs as (subject, issuer, roles ...); none: unauthenticated. */
  identity?: Record<string, unknown>;
  /** convex-subscribe: the function whose change the subscription must receive. */
  trigger?: { function: string; args?: Record<string, unknown>; identity?: Record<string, unknown> };
}

export interface CapabilitySpec {
  capability: string;
  title: string;
  context: SpecContext;
  /** Backing services the harness starts (cli/scripts/runtime/services.mjs names). */
  services: string[];
  /** The project's own Compose services the spec needs (compose context). */
  composeServices?: string[];
  /** Harness-only changes to the project's Compose services, such as a smaller JVM heap or a verbose exporter. */
  composeOverrides?: Record<string, Record<string, unknown>>;
  /** Long-running processes besides the API: "worker", "scheduler". */
  processes?: string[];
  /** Variables the capability requires, with the same names on every stack (spec 5.5). Values may use {service.*}. */
  env: Record<string, string>;
  /** Lower runs first; a spec that disrupts a shared service runs last. Default 50. */
  order?: number;
  /** Per-stack values, referenced as {v.<name>}: the 1.x paths of Django and Gin beside the shared conventions. */
  values?: Record<string, Partial<Record<SpecStack | "default", string>>>;
  probes: Probe[];
}

/**
 * Where the specs are: the repository's folder of spec files, or, in the
 * published package (which ships no scripts/), the one file the build bundles
 * them into, dist/capability-specs.json ({ "<capability>.json": spec }).
 */
export function specsDirectory(): string {
  const candidates = [
    path.resolve(__dirname, "../../scripts/runtime/capabilities/specs"),
    path.resolve(__dirname, "../capability-specs.json"),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error(`The capability specs are missing (looked in ${candidates.join(" and ")}); reinstall praxiflow.`);
  return found;
}

/** File name -> parsed JSON (or the parse error) of every spec in a folder or a bundle. */
function readSpecFiles(source: string): Array<[string, unknown]> {
  if (source.endsWith(".json")) return Object.entries(JSON.parse(readFileSync(source, "utf8")) as Record<string, unknown>);
  return readdirSync(source).filter((name) => name.endsWith(".json")).sort().map((file): [string, unknown] => {
    try {
      return [file, JSON.parse(readFileSync(path.join(source, file), "utf8"))];
    } catch (error) {
      return [file, error];
    }
  });
}

const SPEC_KEYS = new Set([
  "$schema", "capability", "title", "context", "services", "composeServices", "composeOverrides", "processes", "env", "order", "values", "probes",
]);
const PROBE_KEYS = new Set([
  "id", "title", "kind", "stacks", "pending", "clouds", "retry", "save", "after", "expect", "target", "method", "path", "headers", "json",
  "followRedirects", "program", "command", "env", "origin", "mode", "send", "service", "action", "source", "match", "schema", "query",
  "file", "exists", "contains", "matches", "byCloud", "check", "environment", "function", "args", "identity", "trigger",
]);
const EXPECT_KEYS = new Set(["status", "json", "headers", "contains", "notContains", "exitCode", "equals"]);

/** What each kind needs, beyond id, title and kind. */
const REQUIRED: Record<ProbeKind, Array<keyof Probe>> = {
  http: ["path"],
  program: ["program"],
  websocket: ["path", "origin", "mode"],
  service: ["service", "action"],
  log: ["match"],
  sql: ["query", "expect"],
  command: ["command"],
  file: ["file"],
  infra: ["check"],
  "compose-run": ["service"],
  "service-log": ["service", "expect"],
  "convex-run": ["function"],
  "convex-subscribe": ["function", "trigger", "expect"],
};

/** Every problem with a spec, as sentences; empty when it is valid. */
export function validateSpec(spec: unknown, file = "spec"): string[] {
  const problems: string[] = [];
  if (!spec || typeof spec !== "object") return [`${file}: not a JSON object`];
  const value = spec as Record<string, unknown>;
  for (const key of Object.keys(value)) if (!SPEC_KEYS.has(key)) problems.push(`${file}: unknown key "${key}"`);
  if (typeof value.capability !== "string" || !value.capability) problems.push(`${file}: capability must be a capability ID`);
  if (typeof value.title !== "string" || !value.title) problems.push(`${file}: title is required`);
  if (!SPEC_CONTEXTS.includes(value.context as SpecContext)) problems.push(`${file}: context must be one of ${SPEC_CONTEXTS.join(", ")}`);
  if (!Array.isArray(value.services) || value.services.some((item) => typeof item !== "string")) problems.push(`${file}: services must be a list of service names`);
  if (!value.env || typeof value.env !== "object" || Array.isArray(value.env)) problems.push(`${file}: env must be an object (empty when the capability needs no variable)`);
  if (value.values !== undefined) {
    for (const [name, byStack] of Object.entries(value.values as Record<string, unknown>)) {
      for (const stack of Object.keys(byStack as object)) {
        if (stack !== "default" && !SPEC_STACKS.includes(stack as SpecStack)) problems.push(`${file}: values.${name} names an unknown stack "${stack}"`);
      }
    }
  }
  if (!Array.isArray(value.probes) || value.probes.length === 0) {
    problems.push(`${file}: probes must list at least one probe`);
    return problems;
  }
  const ids = new Set<string>();
  for (const [index, raw] of (value.probes as unknown[]).entries()) {
    const where = `${file}: probes[${index}]`;
    if (!raw || typeof raw !== "object") {
      problems.push(`${where} is not an object`);
      continue;
    }
    const probe = raw as Record<string, unknown>;
    for (const key of Object.keys(probe)) if (!PROBE_KEYS.has(key)) problems.push(`${where}: unknown key "${key}"`);
    if (typeof probe.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(probe.id)) problems.push(`${where}: id must be kebab-case`);
    else if (ids.has(probe.id)) problems.push(`${where}: duplicate id "${probe.id}"`);
    else ids.add(probe.id);
    if (typeof probe.title !== "string" || !probe.title) problems.push(`${where}: title is required`);
    if (!PROBE_KINDS.includes(probe.kind as ProbeKind)) {
      problems.push(`${where}: kind must be one of ${PROBE_KINDS.join(", ")}`);
      continue;
    }
    for (const key of REQUIRED[probe.kind as ProbeKind]) {
      if (probe[key] === undefined) problems.push(`${where} (${probe.kind}): ${key} is required`);
    }
    for (const stack of [...((probe.stacks as string[] | undefined) ?? []), ...Object.keys((probe.pending as object | undefined) ?? {})]) {
      if (!SPEC_STACKS.includes(stack as SpecStack)) problems.push(`${where}: unknown stack "${stack}"`);
    }
    if (probe.expect !== undefined) {
      for (const key of Object.keys(probe.expect as object)) if (!EXPECT_KEYS.has(key)) problems.push(`${where}: unknown expect key "${key}"`);
    }
    if (probe.kind === "infra" && !INFRA_CHECKS.includes(probe.check as InfraCheck)) problems.push(`${where}: check must be one of ${INFRA_CHECKS.join(", ")}`);
    if (probe.kind === "service" && !["stop", "start"].includes(probe.action as string)) problems.push(`${where}: action must be stop or start`);
    if (probe.kind === "websocket" && !["refused", "broadcast"].includes(probe.mode as string)) problems.push(`${where}: mode must be refused or broadcast`);
    if (probe.after !== undefined) {
      const after = probe.after as unknown;
      if (!Array.isArray(after) || after.some((id) => typeof id !== "string" || !ids.has(id) || id === probe.id)) problems.push(`${where}: after must list ids of earlier probes`);
    }
    if (probe.retry !== undefined) {
      const retry = probe.retry as Partial<ProbeRetry>;
      if (!Number.isInteger(retry.attempts) || (retry.attempts ?? 0) < 1 || !Number.isInteger(retry.delayMs)) problems.push(`${where}: retry needs whole attempts (>= 1) and delayMs`);
    }
    for (const reference of references(probe)) {
      const [namespace, name] = reference.split(".");
      if (namespace === "v" && !(value.values as Record<string, unknown> | undefined)?.[name!]) problems.push(`${where}: {${reference}} names no entry in values`);
    }
  }
  return problems;
}

/** Every {...} reference in a value. */
function references(value: unknown): string[] {
  if (typeof value === "string") return [...value.matchAll(/\{([a-zA-Z][\w.-]*)\}/g)].map((match) => match[1]!);
  if (Array.isArray(value)) return value.flatMap(references);
  if (value && typeof value === "object") return Object.values(value).flatMap(references);
  return [];
}

/** Reads and validates every spec in a folder (or the build's bundle); throws with all problems found. */
export function loadSpecs(source = specsDirectory()): CapabilitySpec[] {
  const specs: CapabilitySpec[] = [];
  const problems: string[] = [];
  for (const [file, parsed] of readSpecFiles(source)) {
    if (parsed instanceof Error) {
      problems.push(`${file}: ${parsed.message}`);
      continue;
    }
    const found = validateSpec(parsed, file);
    if ((parsed as { capability?: unknown }).capability !== file.replace(/\.json$/, "")) found.push(`${file}: capability must match the file name`);
    problems.push(...found);
    if (found.length === 0) specs.push(parsed as CapabilitySpec);
  }
  if (problems.length > 0) throw new Error(`Invalid capability specs:\n  ${problems.join("\n  ")}`);
  return specs.sort((left, right) => (left.order ?? 50) - (right.order ?? 50) || left.capability.localeCompare(right.capability));
}

let cached: CapabilitySpec[] | undefined;

/** The shipped specs, read once. */
export function capabilitySpecs(): CapabilitySpec[] {
  cached ??= loadSpecs();
  return cached;
}

/** The specs for a set of capabilities, in run order (spec `order`, then name). */
export function specsFor(capabilities: readonly string[], specs: readonly CapabilitySpec[] = capabilitySpecs()): CapabilitySpec[] {
  const wanted = new Set(capabilities);
  return specs.filter((spec) => wanted.has(spec.capability));
}

/** The probes a stack runs, and the ones pending there with their reasons. */
export function probesForStack(spec: CapabilitySpec, stack: SpecStack, cloud?: string): { run: Probe[]; pending: Array<{ probe: Probe; reason: string }> } {
  const run: Probe[] = [];
  const pending: Array<{ probe: Probe; reason: string }> = [];
  for (const probe of spec.probes) {
    if (probe.stacks ? !probe.stacks.includes(stack) : !SERVER_SPEC_STACKS.includes(stack)) continue;
    if (probe.clouds && (!cloud || !probe.clouds.includes(cloud))) continue;
    const reason = probe.pending?.[stack];
    if (reason) pending.push({ probe, reason });
    else run.push(probe);
  }
  return { run, pending };
}

// ---------------------------------------------------------------------------
// References

/** What {...} references resolve against. */
export interface SpecScope {
  stack: SpecStack;
  nonce: string;
  project: { name: string; root: string };
  /** Harness services: name -> { host, port, url, ... }. */
  services: Record<string, unknown>;
  /** Values saved by earlier probes. */
  saved: Record<string, unknown>;
  values: CapabilitySpec["values"];
  cloud?: string;
}

function lookup(source: unknown, dotted: string): unknown {
  let current = source;
  for (const part of dotted.split(".")) {
    if (current === null || current === undefined) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

/** The value of one reference, or undefined. */
function resolveReference(reference: string, scope: SpecScope): unknown {
  const [namespace, ...rest] = reference.split(".");
  const name = rest.join(".");
  switch (namespace) {
    case "nonce":
      return scope.nonce;
    case "stack":
      return scope.stack;
    case "cloud":
      return scope.cloud;
    case "project":
      return lookup(scope.project, name);
    case "service":
      return lookup(scope.services, name);
    case "s":
      return lookup(scope.saved, name);
    case "v": {
      const entry = scope.values?.[name];
      return entry?.[scope.stack] ?? entry?.default;
    }
    default:
      return undefined;
  }
}

/** Replaces every {reference} in a string; throws on one that resolves to nothing. */
export function expand(template: string, scope: SpecScope): string {
  return template.replace(/\{([a-zA-Z][\w.-]*)\}/g, (whole, reference: string) => {
    const value = resolveReference(reference, scope);
    if (value === undefined || value === null) throw new Error(`{${reference}} has no value here`);
    // A value may itself hold references ({v.x} = "/api/v1/rooms/{nonce}").
    return typeof value === "object" ? JSON.stringify(value) : expand(String(value), scope);
  });
}

/** expand() through strings nested in arrays and objects. */
export function expandDeep<T>(value: T, scope: SpecScope): T {
  if (typeof value === "string") return expand(value, scope) as T;
  if (Array.isArray(value)) return value.map((item) => expandDeep(item, scope)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, expandDeep(item, scope)])) as T;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Patterns

/**
 * Checks a value against a pattern; returns undefined when it matches, else
 * what differs. Patterns:
 *
 *   a literal               equal (numbers, booleans, null, strings)
 *   "$any"                  anything, even missing
 *   "$present" / "$absent"  the key exists / does not (in an object)
 *   "$string" "$number" "$boolean" "$object" "$array"   the type
 *   "$nonEmpty"             a non-empty string or array
 *   { "$regex": "..." }     a string matching the expression
 *   { "$not": pattern }     anything that does not match
 *   { "$gte": n } / { "$lte": n }   a number at least / at most n
 *   { "$some": pattern }    an array with at least one matching element
 *   { "$oneOf": [p, ...] }  matches any of the patterns
 *   { key: pattern, ... }   an object whose keys match (other keys are ignored)
 *   [p1, p2]                an array of exactly these elements
 */
export function matchPattern(actual: unknown, pattern: unknown, where = "$"): string | undefined {
  if (typeof pattern === "string" && pattern.startsWith("$")) {
    switch (pattern) {
      case "$any":
        return undefined;
      case "$present":
        return actual === undefined ? `${where} is missing` : undefined;
      case "$absent":
        return actual === undefined ? undefined : `${where} should be absent, is ${JSON.stringify(actual)}`;
      case "$string":
      case "$number":
      case "$boolean":
        return typeof actual === pattern.slice(1) ? undefined : `${where} should be a ${pattern.slice(1)}, is ${JSON.stringify(actual)}`;
      case "$object":
        return actual && typeof actual === "object" && !Array.isArray(actual) ? undefined : `${where} should be an object`;
      case "$array":
        return Array.isArray(actual) ? undefined : `${where} should be an array`;
      case "$nonEmpty":
        return (typeof actual === "string" || Array.isArray(actual)) && actual.length > 0 ? undefined : `${where} should be non-empty, is ${JSON.stringify(actual)}`;
      default:
        // "$" followed by anything else is a literal (an amount such as "$5").
        break;
    }
  }
  if (pattern && typeof pattern === "object" && !Array.isArray(pattern)) {
    const operator = Object.keys(pattern)[0];
    const operand = (pattern as Record<string, unknown>)[operator ?? ""];
    if (Object.keys(pattern).length === 1 && operator?.startsWith("$")) {
      switch (operator) {
        case "$regex":
          return typeof actual === "string" && new RegExp(String(operand)).test(actual) ? undefined : `${where} should match /${String(operand)}/, is ${JSON.stringify(actual)}`;
        case "$not":
          return matchPattern(actual, operand, where) === undefined ? `${where} should not match ${JSON.stringify(operand)}, is ${JSON.stringify(actual)}` : undefined;
        case "$gte":
          return typeof actual === "number" && actual >= Number(operand) ? undefined : `${where} should be at least ${String(operand)}, is ${JSON.stringify(actual)}`;
        case "$lte":
          return typeof actual === "number" && actual <= Number(operand) ? undefined : `${where} should be at most ${String(operand)}, is ${JSON.stringify(actual)}`;
        case "$some":
          if (!Array.isArray(actual)) return `${where} should be an array, is ${JSON.stringify(actual)?.slice(0, 200)}`;
          return actual.some((item, index) => matchPattern(item, operand, `${where}[${index}]`) === undefined)
            ? undefined
            : `no element of ${where} matches ${JSON.stringify(operand)} (${actual.length} element${actual.length === 1 ? "" : "s"})`;
        case "$oneOf":
          return (operand as unknown[]).some((option) => matchPattern(actual, option, where) === undefined)
            ? undefined
            : `${where} matches none of ${JSON.stringify(operand)}, is ${JSON.stringify(actual)}`;
        default:
          break;
      }
    }
    if (!actual || typeof actual !== "object" || Array.isArray(actual)) return `${where} should be an object, is ${JSON.stringify(actual)?.slice(0, 200)}`;
    for (const [key, expected] of Object.entries(pattern)) {
      const problem = matchPattern((actual as Record<string, unknown>)[key], expected, `${where}.${key}`);
      if (problem) return problem;
    }
    return undefined;
  }
  if (Array.isArray(pattern)) {
    if (!Array.isArray(actual) || actual.length !== pattern.length) return `${where} should be ${JSON.stringify(pattern)}, is ${JSON.stringify(actual)}`;
    for (const [index, expected] of pattern.entries()) {
      const problem = matchPattern(actual[index], expected, `${where}[${index}]`);
      if (problem) return problem;
    }
    return undefined;
  }
  return actual === pattern ? undefined : `${where} should be ${JSON.stringify(pattern)}, is ${JSON.stringify(actual)?.slice(0, 200)}`;
}

/** A subset of JSON Schema, enough for the event schemas the templates ship: required, const, enum, type, properties. */
export function checkSchema(value: unknown, schema: Record<string, unknown>, where = "$"): string | undefined {
  const type = schema.type as string | undefined;
  if (type) {
    const actual = Array.isArray(value) ? "array" : value === null ? "null" : Number.isInteger(value) ? "integer" : typeof value;
    const ok = type === actual || (type === "number" && actual === "integer");
    if (!ok) return `${where} should be of type ${type}, is ${JSON.stringify(value)}`;
  }
  if ("const" in schema && value !== schema.const) return `${where} should be ${JSON.stringify(schema.const)}, is ${JSON.stringify(value)}`;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) return `${where} should be one of ${JSON.stringify(schema.enum)}, is ${JSON.stringify(value)}`;
  if (typeof value === "string" && typeof schema.minLength === "number" && value.length < schema.minLength) return `${where} is shorter than ${schema.minLength}`;
  if (typeof value === "number") {
    if (typeof schema.minimum === "number" && value < schema.minimum) return `${where} is below ${schema.minimum}`;
    if (typeof schema.maximum === "number" && value > schema.maximum) return `${where} is above ${schema.maximum}`;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of (schema.required as string[] | undefined) ?? []) {
      if (!(key in value)) return `${where}.${key} is required`;
    }
    for (const [key, property] of Object.entries((schema.properties as Record<string, Record<string, unknown>> | undefined) ?? {})) {
      if (key in value) {
        const problem = checkSchema((value as Record<string, unknown>)[key], property, `${where}.${key}`);
        if (problem) return problem;
      }
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Running

/** What one probe produced, for its expectations and `save`. */
export interface ProbeOutcome {
  status?: number;
  /** Lower-case header names. */
  headers?: Record<string, string>;
  /** The body, output or log text the contains checks read. */
  text?: string;
  /** Parsed JSON (a body, a program's result, a matching log line). */
  json?: unknown;
  exitCode?: number;
}

/** An executor runs one probe kind, already expanded, and returns what it saw. It throws when it cannot run the probe at all. */
export type ProbeExecutor = (probe: Probe, scope: SpecScope) => Promise<ProbeOutcome>;
export type ProbeExecutors = Partial<Record<ProbeKind, ProbeExecutor>>;

/** Thrown by an executor (or reported by runSpec) when the kind cannot run in this setting, such as a program probe in `praxiflow verify`. */
export class ProbeUnsupportedError extends Error {}

export type ProbeStatus = "passed" | "failed" | "pending" | "unsupported";

export interface ProbeResult {
  id: string;
  title: string;
  kind: ProbeKind;
  status: ProbeStatus;
  /** Why it failed, is pending or could not run. */
  detail?: string;
  durationMs: number;
}

export type SpecStatus = "passed" | "failed" | "pending" | "partial";

export interface SpecResult {
  capability: string;
  stack: SpecStack;
  /** passed: every probe passed (some may be pending); partial: none failed but some could not run here; failed: one failed. */
  status: SpecStatus;
  probes: ProbeResult[];
  /** Set when the whole spec is pending on this stack (the CLI cannot generate the capability there yet). */
  reason?: string;
}

/** Checks an outcome against an expectation; returns what differs. */
export function checkExpect(outcome: ProbeOutcome, expectation: ProbeExpect | undefined): string | undefined {
  if (!expectation) return undefined;
  if (expectation.status !== undefined) {
    const allowed = Array.isArray(expectation.status) ? expectation.status : [expectation.status];
    if (!allowed.includes(outcome.status ?? -1)) return `status ${outcome.status ?? "none"}, expected ${allowed.join(" or ")}${outcome.text ? `: ${outcome.text.slice(0, 300)}` : ""}`;
  }
  if (expectation.exitCode !== undefined && outcome.exitCode !== expectation.exitCode) {
    return `exit code ${outcome.exitCode ?? "none"}, expected ${expectation.exitCode}${outcome.text ? `:\n${outcome.text.slice(-1500)}` : ""}`;
  }
  if (expectation.equals !== undefined && (outcome.text ?? "").trim() !== expectation.equals) {
    return `got ${JSON.stringify((outcome.text ?? "").trim())}, expected ${JSON.stringify(expectation.equals)}`;
  }
  for (const [name, pattern] of Object.entries(expectation.headers ?? {})) {
    const problem = matchPattern(outcome.headers?.[name.toLowerCase()], pattern, `header ${name}`);
    if (problem) return problem;
  }
  if (expectation.json !== undefined) {
    if (outcome.json === undefined) return `expected JSON, got ${JSON.stringify((outcome.text ?? "").slice(0, 300))}`;
    const problem = matchPattern(outcome.json, expectation.json);
    if (problem) return problem;
  }
  for (const text of expectation.contains ?? []) {
    if (!(outcome.text ?? "").includes(text)) return `does not contain ${JSON.stringify(text)}${outcome.text !== undefined ? ` (got ${JSON.stringify(outcome.text.slice(0, 500))})` : ""}`;
  }
  for (const text of expectation.notContains ?? []) {
    if ((outcome.text ?? "").includes(text)) return `contains ${JSON.stringify(text)}, which it must not`;
  }
  return undefined;
}

/** Reads a `save` source from an outcome. */
export function savedValue(outcome: ProbeOutcome, source: string): unknown {
  if (source.startsWith("jwtSigningInput:")) return jwtSigningInput(lookup(outcome.json, source.slice("jwtSigningInput:".length)));
  if (source === "status") return outcome.status;
  if (source === "output") return outcome.text;
  if (source.startsWith("header:")) return outcome.headers?.[source.slice("header:".length).toLowerCase()];
  if (source === "$") return outcome.json;
  return lookup(outcome.json, source);
}

/**
 * The signing input of a compact JWT (`<header>.<payload>`, without the
 * signature), so a probe can send the real token with only its signature
 * replaced: a middleware that decodes without verifying accepts it, where a
 * malformed string is refused by any decoder. Undefined for anything that is
 * not three non-empty dot-separated segments, so the probe that reads it fails.
 */
function jwtSigningInput(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const segments = value.split(".");
  if (segments.length !== 3 || segments.some((segment) => segment === "")) return undefined;
  return `${segments[0]}.${segments[1]}`;
}

export interface RunSpecOptions {
  stack: SpecStack;
  executors: ProbeExecutors;
  scope: Omit<SpecScope, "saved" | "values" | "stack">;
  sleep?: (milliseconds: number) => Promise<void>;
  now?: () => number;
  /** Hears each probe as it finishes. */
  onProbe?: (result: ProbeResult) => void;
}

/**
 * Runs a spec's probes for a stack, in order. A probe that fails stops the
 * spec (later probes usually depend on it). Pending probes are reported, not
 * run; a kind without an executor is reported as unsupported and the spec
 * continues, so `praxiflow verify` can run the HTTP part of a spec. A probe
 * that reads a value ({s.name}) an unsupported probe would have saved is
 * unsupported too.
 */
export async function runSpec(spec: CapabilitySpec, options: RunSpecOptions): Promise<SpecResult> {
  const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const now = options.now ?? (() => Date.now());
  const scope: SpecScope = { ...options.scope, stack: options.stack, saved: {}, values: spec.values };
  const results: ProbeResult[] = [];
  const report = (result: ProbeResult) => {
    results.push(result);
    options.onProbe?.(result);
  };
  const { run, pending } = probesForStack(spec, options.stack, scope.cloud);
  // Values a probe that could not run here would have saved. A later probe that
  // reads one cannot run either: it is reported as unsupported, not failed.
  const unavailable = new Set<string>();
  /** Probes that were pending or could not run here; a probe `after` one of them is not run either. */
  const skipped = new Map<string, ProbeStatus>();
  const unsupportedHere = (probe: Probe, detail: string, durationMs = 0) => {
    for (const name of Object.keys(probe.save ?? {})) unavailable.add(name);
    skipped.set(probe.id, "unsupported");
    report({ id: probe.id, title: probe.title, kind: probe.kind, status: "unsupported", detail, durationMs });
  };
  for (const probe of spec.probes) {
    const waiting = pending.find((item) => item.probe === probe);
    if (waiting) {
      skipped.set(probe.id, "pending");
      report({ id: probe.id, title: probe.title, kind: probe.kind, status: "pending", detail: waiting.reason, durationMs: 0 });
      continue;
    }
    if (!run.includes(probe)) continue;
    const before = (probe.after ?? []).find((id) => skipped.has(id));
    if (before && skipped.get(before) === "pending") {
      skipped.set(probe.id, "pending");
      report({ id: probe.id, title: probe.title, kind: probe.kind, status: "pending", detail: `runs after ${before}, which is pending here`, durationMs: 0 });
      continue;
    }
    if (before) {
      unsupportedHere(probe, `runs after ${before}, which does not run here`);
      continue;
    }
    const needs = savedReferences(probe).filter((name) => unavailable.has(name));
    if (needs.length > 0) {
      unsupportedHere(probe, `needs ${needs.map((name) => `{s.${name}}`).join(", ")}, saved by a probe that does not run here`);
      continue;
    }
    const started = now();
    const executor = options.executors[probe.kind];
    if (!executor) {
      unsupportedHere(probe, `${probe.kind} probes do not run here`);
      continue;
    }
    let failure: string | undefined;
    let unsupported: string | undefined;
    const attempts = probe.retry?.attempts ?? 1;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const expanded = expandDeep({ ...probe, expect: probe.expect }, scope);
        const outcome = await executor(expanded, scope);
        failure = checkExpect(outcome, expanded.expect);
        if (!failure) {
          for (const [name, source] of Object.entries(probe.save ?? {})) scope.saved[name] = savedValue(outcome, source);
          break;
        }
      } catch (error) {
        if (error instanceof ProbeUnsupportedError) {
          unsupported = error.message;
          break;
        }
        failure = error instanceof Error ? error.message : String(error);
      }
      if (attempt < attempts) await sleep(probe.retry!.delayMs);
    }
    const durationMs = Math.max(0, Math.round(now() - started));
    if (unsupported) {
      unsupportedHere(probe, unsupported, durationMs);
      continue;
    }
    if (failure) {
      report({ id: probe.id, title: probe.title, kind: probe.kind, status: "failed", detail: failure, durationMs });
      break;
    }
    report({ id: probe.id, title: probe.title, kind: probe.kind, status: "passed", durationMs });
  }
  const failed = results.some((result) => result.status === "failed");
  const unsupportedAny = results.some((result) => result.status === "unsupported");
  const ranAny = results.some((result) => result.status === "passed");
  const status: SpecStatus = failed ? "failed" : unsupportedAny ? "partial" : ranAny ? "passed" : "pending";
  return { capability: spec.capability, stack: options.stack, status, probes: results };
}

/** The saved values ({s.<name>}) a probe reads. */
function savedReferences(probe: Probe): string[] {
  return [...new Set([...JSON.stringify(probe).matchAll(/\{s\.([A-Za-z][\w-]*)/g)].map((match) => match[1]!))];
}

/** The HTTP executor both runners share: `request` performs the call and never throws (status 0 on a connection error). */
export interface SpecHttpRequest {
  (url: string, options: { method: string; headers?: Record<string, string>; json?: unknown; timeoutMs: number; followRedirects?: boolean }): Promise<{ status: number; body: string; headers?: Record<string, string> }>;
}

export function httpExecutor(baseUrl: (target: string, scope: SpecScope) => Promise<string> | string, request: SpecHttpRequest, timeoutMs = 15_000): ProbeExecutor {
  return async (probe, scope) => {
    const base = await baseUrl(probe.target ?? "api", scope);
    const response = await request(`${base}${probe.path}`, {
      method: probe.method ?? "GET",
      headers: probe.headers,
      json: probe.json,
      timeoutMs,
      followRedirects: probe.followRedirects,
    });
    if (response.status === 0) throw new Error(`${probe.method ?? "GET"} ${probe.path} could not connect: ${response.body}`);
    let json: unknown;
    try {
      json = JSON.parse(response.body);
    } catch {
      json = undefined;
    }
    const headers = Object.fromEntries(Object.entries(response.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
    return { status: response.status, headers, text: response.body, json };
  };
}

/** The spec's environment with {service.*} references filled in. */
export function specEnvironment(specs: readonly CapabilitySpec[], scope: Omit<SpecScope, "saved" | "values">): Record<string, string> {
  const env: Record<string, string> = {};
  for (const spec of specs) {
    for (const [key, value] of Object.entries(spec.env)) env[key] = expand(value, { ...scope, saved: {}, values: spec.values });
  }
  return env;
}
