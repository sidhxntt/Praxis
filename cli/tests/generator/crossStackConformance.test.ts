import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateProject } from "../../src/generator/generate";
import { generateResource } from "../../src/generators";
import type { PythonTools } from "../../src/generators/django/tools";

/*
 * Spec 5.5 and the phase 3 acceptance: health paths, the error envelope, the
 * pagination shape and the environment variable names for the same concepts
 * are byte-identical on Express, Django and Gin.
 *
 * Each stack's contract is read from the code it generates (comments
 * stripped, so a docstring that describes the contract does not count), then
 * the three are compared with toEqual. A difference names the stack and the
 * part of the contract that drifted.
 */

type Stack = "express" | "django" | "gin";
const STACKS: readonly Stack[] = ["express", "django", "gin"];

interface Contract {
  health: { live: string; ready: string; startup: string };
  /** Every value the health probes put in {"status": ...}. */
  healthStatuses: string[];
  envelope: { wrapper: string; fields: string[]; optional: string[] };
  pagination: { query: string[]; fields: string[]; defaultLimit: number; maxLimit: number };
}

const roots: string[] = [];
const projects = new Map<Stack, string>();
const contracts = new Map<Stack, Contract>();
const envKeys = new Map<Stack, string[]>();

const read = (stack: Stack, file: string) => readFile(path.join(projects.get(stack)!, file), "utf8");

/** Source without comments; string contents are kept (they are what is compared). */
function code(source: string, language: "ts" | "go" | "py"): string {
  if (language === "py") {
    return source
      .replace(/"""[\s\S]*?"""/g, "")
      .split("\n")
      .map((line) => line.replace(/(^|\s)#.*$/, "$1"))
      .join("\n");
  }
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"])\/\/.*$/, "$1"))
    .join("\n");
}

function one(source: string, pattern: RegExp, what: string): string {
  const match = pattern.exec(source);
  if (!match) throw new Error(`${what}: ${pattern} did not match`);
  return match[1];
}

function all(source: string, pattern: RegExp): string[] {
  return [...source.matchAll(pattern)].map((match) => match[1]);
}

const sorted = (values: Iterable<string>) => [...new Set(values)].sort();

function stubPython(): PythonTools {
  return { async format() {}, async schema() {} };
}

async function expressContract(): Promise<Contract> {
  const health = code(await read("express", "src/http/health.ts"), "ts");
  const errors = code(await read("express", "src/http/errors.ts"), "ts");
  const pagination = code(await read("express", "src/http/pagination.ts"), "ts");
  const envelope = one(errors, /export interface ErrorEnvelope \{\n\s*(\w+): \{([\s\S]*?)\n\s*\};\n\}/, "ErrorEnvelope");
  const body = /export interface ErrorEnvelope \{\n\s*\w+: \{([\s\S]*?)\n\s*\};\n\}/.exec(errors)![1];
  const fields = [...body.matchAll(/^\s*(\w+)(\??):/gm)];
  const page = /export interface Page<T> \{([\s\S]*?)\n\}/.exec(pagination)![1];
  const query = /const queryShape = z\.object\(\{([\s\S]*?)\n\}\);/.exec(pagination)![1];
  return {
    health: {
      live: one(health, /\blive: "([^"]+)"/, "live"),
      ready: one(health, /\bready: "([^"]+)"/, "ready"),
      startup: one(health, /\bstartup: "([^"]+)"/, "startup"),
    },
    healthStatuses: sorted(all(health, /send\(response, \d+, \{ status: "(\w+)" \}\)/g)),
    envelope: { wrapper: envelope, fields: fields.map((field) => field[1]), optional: fields.filter((field) => field[2]).map((field) => field[1]) },
    pagination: {
      query: all(query, /^\s*(\w+): z\./gm),
      fields: all(page, /^\s*(\w+):/gm),
      defaultLimit: Number(one(pagination, /DEFAULT_PAGE_SIZE = (\d+);/, "default")),
      maxLimit: Number(one(pagination, /MAX_PAGE_SIZE = (\d+);/, "max")),
    },
  };
}

/** The keys add resource's list view writes, when its Page serializer declares the same fields. */
function listFields(views: string, serializer: string): string[] {
  const match = /Page\(\{"(\w+)": page\.items, "(\w+)": page\.next_cursor\}\)/.exec(views);
  if (!match) throw new Error("the list view's Page({...}) did not match");
  const fields = [match[1], match[2]];
  for (const field of fields) if (!new RegExp(`^\\s*${field} = `, "m").test(serializer)) throw new Error(`the Page serializer has no ${field}`);
  return fields;
}

async function djangoContract(): Promise<Contract> {
  const urls = code(await read("django", "core/http/urls.py"), "py");
  const health = code(await read("django", "core/http/health.py"), "py");
  const errors = code(await read("django", "core/http/errors.py"), "py");
  const pagination = code(await read("django", "core/http/pagination.py"), "py");
  // The list response is written by add resource: its view and its Page serializer.
  const views = code(await read("django", "modules/orders/views.py"), "py");
  const serializers = await read("django", "modules/orders/serializers.py");
  const route = (name: string) => `/${one(urls, new RegExp(`path\\("([^"]+)", \\w+\\.as_view\\(\\), name="health-${name}"\\)`), name)}`;
  const envelope = /def envelope\([^)]*\)[^:]*:\n([\s\S]*?)\n\n/.exec(errors)![1];
  const required = all(one(envelope, /body: [^=]+= \{([^}]*)\}/, "body"), /"(\w+)":/g);
  const conditional = all(envelope, /^ {8}body\["(\w+)"\]/gm);
  const trailing = all(envelope, /^ {4}body\["(\w+)"\]/gm);
  const pageSerializer = one(serializers, /^class \w+Page\(serializers\.Serializer(?:\[Any\])?\):\n([\s\S]*?)\n\n\n/m, "Page serializer");
  return {
    health: { live: route("live"), ready: route("ready"), startup: route("startup") },
    healthStatuses: sorted(all(health, /return \(?\d+, "(\w+)"\)?/g)),
    envelope: {
      wrapper: one(envelope, /return \{"(\w+)": body\}/, "wrapper"),
      fields: [...required, ...conditional, ...trailing],
      optional: conditional,
    },
    pagination: {
      query: all(pagination, /query\.get\("(\w+)"\)/g),
      fields: listFields(views, pageSerializer),
      defaultLimit: Number(one(pagination, /^DEFAULT_PAGE_SIZE = (\d+)$/m, "default")),
      maxLimit: Number(one(pagination, /^MAX_PAGE_SIZE = (\d+)$/m, "max")),
    },
  };
}

async function ginContract(): Promise<Contract> {
  const health = code(await read("gin", "internal/http/health.go"), "go");
  const errors = code(await read("gin", "internal/http/errors.go"), "go");
  const pagination = code(await read("gin", "internal/http/pagination.go"), "go");
  const body = /type EnvelopeBody struct \{([\s\S]*?)\n\}/.exec(errors)![1];
  const tags = all(body, /`json:"([^"]+)"`/g);
  const page = /type Page\[T any\] struct \{([\s\S]*?)\n\}/.exec(pagination)![1];
  return {
    health: {
      live: one(health, /LivePath\s+= "([^"]+)"/, "live"),
      ready: one(health, /ReadyPath\s+= "([^"]+)"/, "ready"),
      startup: one(health, /StartupPath\s+= "([^"]+)"/, "startup"),
    },
    healthStatuses: sorted(all(health, /send\(c, http\.Status\w+, "(\w+)"\)/g)),
    envelope: {
      wrapper: one(errors, /type Envelope struct \{\n\s*Error EnvelopeBody `json:"(\w+)"`/, "wrapper"),
      fields: tags.map((tag) => tag.split(",")[0]),
      optional: tags.filter((tag) => tag.includes(",omitempty")).map((tag) => tag.split(",")[0]),
    },
    pagination: {
      query: [one(pagination, /c\.GetQuery\("(\w+)"\)/, "limit"), one(pagination, /c\.Query\("(\w+)"\)/, "cursor")],
      fields: all(page, /`json:"(\w+)"`/g),
      defaultLimit: Number(one(pagination, /DefaultPageSize = (\d+)/, "default")),
      maxLimit: Number(one(pagination, /MaxPageSize\s+= (\d+)/, "max")),
    },
  };
}

/** The variable names .env.example declares (commented-out examples included). */
function declaredKeys(example: string): string[] {
  return sorted(all(example, /^#?\s*([A-Z][A-Z0-9_]*)=/gm));
}

/** One concept, one name: every stack reads these, and by exactly this name (spec 5.5, section 17). */
const SHARED_ENV = [
  "AUTH_RATE_LIMIT_MAX",
  "AUTH_RATE_LIMIT_WINDOW_MS",
  "CORS_ORIGIN",
  "DATABASE_CONNECT_TIMEOUT_MS",
  "DATABASE_POOL_MAX",
  "DATABASE_STATEMENT_TIMEOUT_MS",
  "DATABASE_URL",
  "HEALTH_CHECK_TIMEOUT_MS",
  "HTTP_BODY_LIMIT_BYTES",
  "HTTP_HEADERS_TIMEOUT_MS",
  "HTTP_KEEP_ALIVE_TIMEOUT_MS",
  "HTTP_REQUEST_TIMEOUT_MS",
  "IDEMPOTENCY_TTL_SECONDS",
  "JWT_REFRESH_TTL_SECONDS",
  "JWT_SIGNING_KEY",
  "JWT_TTL_SECONDS",
  "LOG_LEVEL",
  "PORT",
  "RATE_LIMIT_MAX",
  "RATE_LIMIT_WINDOW_MS",
  "REDIS_CONNECT_TIMEOUT_MS",
  "REDIS_URL",
  "SHUTDOWN_DRAIN_TIMEOUT_MS",
  "SHUTDOWN_TASK_TIMEOUT_MS",
  "TRUSTED_PROXIES",
];

/**
 * Settings that belong to one runtime. The environment selector keeps each
 * platform's own name (NODE_ENV, APP_ENV, DJANGO_SETTINGS_MODULE), as
 * section 17 records for Gin; the rest are Django's own settings.
 */
const STACK_ENV: Readonly<Record<Stack, readonly string[]>> = {
  express: ["NODE_ENV"],
  django: ["ALLOWED_HOSTS", "DJANGO_DEBUG", "DJANGO_SECRET_KEY", "DJANGO_SETTINGS_MODULE"],
  gin: ["APP_ENV"],
};

beforeAll(async () => {
  for (const stack of STACKS) {
    const root = await mkdtemp(path.join(os.tmpdir(), `praxis-conformance-${stack}-`));
    roots.push(root);
    const project = await generateProject({
      schemaVersion: 4,
      name: `conformance-${stack}`,
      shape: "backend",
      ...(stack === "express" ? { packageManager: "npm" } : {}),
      backend: { architecture: "server", stack, auth: { provider: "jwt" }, capabilities: { requested: ["redis-cache"] } },
      installDependencies: false,
      initializeGit: false,
    } as never, { cwd: root, praxisVersion: "9.9.9" });
    projects.set(stack, project);
    envKeys.set(stack, declaredKeys(await read(stack, ".env.example")));
  }
  await generateResource("orders", { cwd: projects.get("django")!, fields: "title:string", now: new Date(Date.UTC(2026, 11, 22)), python: stubPython() });
  contracts.set("express", await expressContract());
  contracts.set("django", await djangoContract());
  contracts.set("gin", await ginContract());
}, 120_000);

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

describe("Express, Django and Gin share one HTTP contract (spec 5.5)", () => {
  it("serve health at the same paths, with the same status values", () => {
    expect(contracts.get("express")!.health).toEqual({ live: "/api/v1/health/live", ready: "/api/v1/health/ready", startup: "/api/v1/health/startup" });
    expect(contracts.get("express")!.healthStatuses).toEqual(["ok", "ready", "unavailable"]);
    for (const stack of ["django", "gin"] as const) {
      expect(contracts.get(stack)!.health, stack).toEqual(contracts.get("express")!.health);
      expect(contracts.get(stack)!.healthStatuses, stack).toEqual(contracts.get("express")!.healthStatuses);
    }
  });

  it("describe the same health paths in openapi/openapi.yaml", async () => {
    const paths = async (stack: Stack) => all(await read(stack, "openapi/openapi.yaml"), /^ {2}(\/api\/v1\/health\/\w+):$/gm);
    expect(await paths("express")).toEqual(["/api/v1/health/live", "/api/v1/health/ready", "/api/v1/health/startup"]);
    expect(await paths("django")).toEqual(await paths("express"));
    expect(await paths("gin")).toEqual(await paths("express"));
  });

  it("write the same error envelope: the same wrapper, field names, order and optional details", () => {
    expect(contracts.get("express")!.envelope).toEqual({ wrapper: "error", fields: ["status", "code", "message", "details", "requestId"], optional: ["details"] });
    for (const stack of ["django", "gin"] as const) expect(contracts.get(stack)!.envelope, stack).toEqual(contracts.get("express")!.envelope);
  });

  it("document the envelope and the page with byte-identical schemas where the document is written by hand (Express and Gin)", async () => {
    const schema = (document: string, name: string) => one(document, new RegExp(`^( {4}${name}:\\n(?: {6}.*\\n|\\n)+)`, "m"), name);
    const express = await read("express", "openapi/openapi.yaml");
    const gin = await read("gin", "openapi/openapi.yaml");
    for (const name of ["ErrorEnvelope", "PageInfo"]) expect(schema(gin, name), name).toBe(schema(express, name));
  });

  it("paginate the same way: ?limit=&cursor= in, {items, nextCursor} out, 20 by default and at most 100", () => {
    expect(contracts.get("express")!.pagination).toEqual({ query: ["limit", "cursor"], fields: ["items", "nextCursor"], defaultLimit: 20, maxLimit: 100 });
    for (const stack of ["django", "gin"] as const) expect(contracts.get(stack)!.pagination, stack).toEqual(contracts.get("express")!.pagination);
  });

  it("name every shared setting identically in .env.example", () => {
    for (const stack of STACKS) {
      const keys = envKeys.get(stack)!;
      expect(SHARED_ENV.filter((key) => !keys.includes(key)), `${stack} is missing shared settings`).toEqual([]);
    }
  });

  it("declare nothing beyond the shared names and each runtime's own settings (no stack-only exceptions)", () => {
    for (const stack of STACKS) expect(envKeys.get(stack), stack).toEqual(sorted([...SHARED_ENV, ...STACK_ENV[stack]]));
  });

  it("bound the JWT lifetimes to the same ranges: access 60 s to 1 day, refresh 5 minutes to 90 days", async () => {
    // An integer expression as the templates write it (`24 * 3_600`); nothing else is evaluated.
    const evaluate = (expression: string) => expression.replace(/_/g, "").split("*").reduce((product, factor) => product * Number(factor.trim()), 1);
    const express = code(await read("express", "src/config/index.ts"), "ts");
    const django = code(await read("django", "config/settings/base.py"), "py");
    const gin = code(await read("gin", "internal/config/auth.go"), "go");
    const expressRange = (key: string) => {
      const match = new RegExp(`${key}: withDefault\\(integer\\(([^,]+), ([^)]+)\\), ([^)]+)\\)`).exec(express);
      if (!match) throw new Error(`Express ${key} did not match`);
      return { fallback: evaluate(match[3]), min: evaluate(match[1]), max: evaluate(match[2]) };
    };
    const djangoRange = (key: string) => {
      const match = new RegExp(`read_integer\\(os\\.environ, "${key}", ([^,]+), ([^,]+), ([^)]+)\\)`).exec(django);
      if (!match) throw new Error(`Django ${key} did not match`);
      return { fallback: evaluate(match[1]), min: evaluate(match[2]), max: evaluate(match[3]) };
    };
    const ginConstant = (name: string) => evaluate(one(gin, new RegExp(`\\b${name}\\s+= ([\\d_ *]+)\\n`), name));
    const ginRange = (key: string) => {
      const match = new RegExp(`r\\.integer\\("${key}", ([\\d_]+), (\\w+), (\\w+)\\)`).exec(gin);
      if (!match) throw new Error(`Gin ${key} did not match`);
      return { fallback: evaluate(match[1]), min: ginConstant(match[2]), max: ginConstant(match[3]) };
    };
    const expected = {
      JWT_TTL_SECONDS: { fallback: 900, min: 60, max: 86_400 },
      JWT_REFRESH_TTL_SECONDS: { fallback: 604_800, min: 300, max: 7_776_000 },
    };
    for (const [key, range] of Object.entries(expected)) {
      expect(expressRange(key), `express ${key}`).toEqual(range);
      expect(djangoRange(key), `django ${key}`).toEqual(range);
      expect(ginRange(key), `gin ${key}`).toEqual(range);
    }
  });

  it("read every shared setting in Django's code, not only in .env.example", async () => {
    const sources = await Promise.all(["core/config.py", "config/settings/base.py", "config/gunicorn.py"].map((file) => read("django", file)));
    const source = sources.map((text) => code(text, "py")).join("\n");
    expect(SHARED_ENV.filter((key) => !source.includes(`"${key}"`)), "names .env.example declares but Django never reads").toEqual([]);
  });
});
