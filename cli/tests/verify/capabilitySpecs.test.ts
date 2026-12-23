import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CAPABILITIES } from "../../src/config/capabilities";
import {
  capabilitySpecs,
  checkExpect,
  checkSchema,
  expand,
  loadSpecs,
  matchPattern,
  ProbeUnsupportedError,
  probesForStack,
  runSpec,
  savedValue,
  SPEC_STACKS,
  specEnvironment,
  specsDirectory,
  validateSpec,
  type CapabilitySpec,
  type Probe,
  type ProbeExecutors,
  type SpecScope,
} from "../../src/verify/capabilitySpecs";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const scope = (overrides: Partial<SpecScope> = {}): SpecScope => ({
  stack: "gin",
  nonce: "n0nce",
  project: { name: "shop", root: "/tmp/shop" },
  services: { redis: { host: "127.0.0.1", port: 6390 }, smtp: { host: "127.0.0.1", port: 1025, http: { host: "127.0.0.1", port: 8025 } } },
  saved: { pair: { access: "a.b.c" } },
  values: { mePath: { default: "/api/v1/me", gin: "/api/v1/auth/me" }, room: { default: "/rooms/{nonce}" } },
  ...overrides,
});

describe("the capability spec files", () => {
  it("cover every capability once, each valid, named after its file", () => {
    const specs = loadSpecs();
    expect(specs.map((spec) => spec.capability).sort()).toEqual([...CAPABILITIES].sort());
    expect(specsDirectory()).toMatch(/scripts[\\/]runtime[\\/]capabilities[\\/]specs$/);
    expect(capabilitySpecs()).toHaveLength(29);
  });

  it("give every probe a value for each stack it runs on", () => {
    for (const spec of loadSpecs()) {
      for (const stack of SPEC_STACKS) {
        // Pending probes do not run, so they may wait for their stack's value.
        for (const probe of probesForStack(spec, stack, "aws").run) {
          for (const [, reference] of JSON.stringify(probe).matchAll(/\{(v\.[\w-]+)\}/g)) {
            const name = reference!.slice(2);
            const entry = spec.values?.[name];
            expect(entry?.[stack] ?? entry?.default, `${spec.capability} ${probe.id} on ${stack}: {${reference}}`).toBeDefined();
          }
        }
      }
    }
  });

  it("run every static spec's infrastructure checks through infra.mjs and every compose spec against named services", () => {
    for (const spec of loadSpecs()) {
      if (spec.context === "static") expect(spec.probes.some((probe) => probe.kind === "infra"), spec.capability).toBe(true);
      if (spec.context !== "compose") expect(spec.probes.some((probe) => probe.kind === "compose-run" || probe.kind === "service-log"), spec.capability).toBe(false);
      if (spec.context === "static") expect(spec.probes.every((probe) => probe.kind === "file" || probe.kind === "infra"), spec.capability).toBe(true);
    }
  });

  it("are refused with every problem listed", () => {
    expect(validateSpec({ capability: "x", title: "t", context: "cloud", services: [], env: {}, probes: [] }, "x.json")).toEqual([
      "x.json: context must be one of host, compose, static",
      "x.json: probes must list at least one probe",
    ]);
    const problems = validateSpec({
      capability: "x", title: "t", context: "host", services: [], env: {}, colour: "red",
      probes: [
        { id: "One", title: "t", kind: "http" },
        { id: "two", title: "t", kind: "smoke" },
        { id: "three", title: "t", kind: "http", path: "{v.missing}", stacks: ["rust"], expect: { code: 1 } },
        { id: "three", title: "t", kind: "service", service: "redis", action: "pause" },
      ],
    }, "x.json");
    expect(problems).toEqual([
      'x.json: unknown key "colour"',
      "x.json: probes[0]: id must be kebab-case",
      "x.json: probes[0] (http): path is required",
      "x.json: probes[1]: kind must be one of http, program, websocket, service, log, sql, command, file, infra, compose-run, service-log, convex-run, convex-subscribe",
      'x.json: probes[2]: unknown stack "rust"',
      'x.json: probes[2]: unknown expect key "code"',
      "x.json: probes[2]: {v.missing} names no entry in values",
      'x.json: probes[3]: duplicate id "three"',
      "x.json: probes[3]: action must be stop or start",
    ]);
  });

  it("must be named after their capability", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "praxis-specs-"));
    roots.push(directory);
    writeFileSync(path.join(directory, "sentry.json"), JSON.stringify({ capability: "elk", title: "t", context: "host", services: [], env: {}, probes: [{ id: "a", title: "t", kind: "http", path: "/" }] }));
    expect(() => loadSpecs(directory)).toThrow(/sentry\.json: capability must match the file name/);
  });
});

describe("references", () => {
  it("expand the nonce, the project, services, saved values and per-stack values", () => {
    expect(expand("{v.mePath}?n={nonce}", scope())).toBe("/api/v1/auth/me?n=n0nce");
    expect(expand("{v.mePath}", scope({ stack: "express" }))).toBe("/api/v1/me");
    expect(expand("redis://{service.redis.host}:{service.redis.port}/0", scope())).toBe("redis://127.0.0.1:6390/0");
    expect(expand("Bearer {s.pair.access} for {project.name}", scope())).toBe("Bearer a.b.c for shop");
    // A value may hold references of its own.
    expect(expand("{v.room}", scope())).toBe("/rooms/n0nce");
    // Braces that are not references (JSON, regular expressions) stay.
    expect(expand('{"message":"hi"} [0-9]{2}', scope())).toBe('{"message":"hi"} [0-9]{2}');
  });

  it("refuse a reference with no value", () => {
    expect(() => expand("{s.missing}", scope())).toThrow("{s.missing} has no value here");
    expect(() => expand("{service.kafka.host}", scope())).toThrow("{service.kafka.host} has no value here");
  });

  it("fill a spec's environment from the services that are running", () => {
    const redis = loadSpecs().find((spec) => spec.capability === "redis-cache")!;
    expect(specEnvironment([redis], scope())).toEqual({ REDIS_URL: "redis://127.0.0.1:6390/0" });
  });
});

describe("patterns", () => {
  it("match literals, types, presence and operators", () => {
    expect(matchPattern({ a: 1, b: "x", c: [1, 2] }, { a: 1, b: "$string", c: "$nonEmpty", d: "$absent" })).toBeUndefined();
    expect(matchPattern({ a: 1 }, { a: 2 })).toBe("$.a should be 2, is 1");
    expect(matchPattern({}, { a: "$present" })).toBe("$.a is missing");
    expect(matchPattern({ a: 1 }, { a: "$absent" })).toBe("$.a should be absent, is 1");
    expect(matchPattern("Bearer x", { $regex: "^Bearer " })).toBeUndefined();
    expect(matchPattern("nginx/1.2", { $not: { $regex: "[0-9]" } })).toBe('$ should not match {"$regex":"[0-9]"}, is "nginx/1.2"');
    expect(matchPattern(3, { $gte: 1 })).toBeUndefined();
    expect(matchPattern(0, { $gte: 1 })).toBe("$ should be at least 1, is 0");
    expect(matchPattern(403, { $oneOf: [401, 403] })).toBeUndefined();
    expect(matchPattern([{ id: 1 }, { id: 2 }], { $some: { id: 2 } })).toBeUndefined();
    expect(matchPattern([{ id: 1 }], { $some: { id: 2 } })).toBe('no element of $ matches {"id":2} (1 element)');
    expect(matchPattern([1, 2], [1, 2])).toBeUndefined();
    expect(matchPattern([1], [1, 2])).toBe("$ should be [1,2], is [1]");
    expect(matchPattern("anything", "$any")).toBeUndefined();
  });

  it("check a value against the subset of JSON Schema the audit event schema uses", () => {
    const schema = {
      type: "object",
      required: ["event_type", "status"],
      properties: { event_type: { const: "audit.http_mutation" }, status: { type: "integer", minimum: 100, maximum: 599 }, method: { enum: ["POST"] } },
    };
    expect(checkSchema({ event_type: "audit.http_mutation", status: 404, method: "POST", extra: true }, schema)).toBeUndefined();
    expect(checkSchema({ event_type: "audit.http_mutation" }, schema)).toBe("$.status is required");
    expect(checkSchema({ event_type: "audit.http_mutation", status: 99 }, schema)).toBe("$.status is below 100");
    expect(checkSchema({ event_type: "x", status: 200 }, schema)).toBe('$.event_type should be "audit.http_mutation", is "x"');
    expect(checkSchema({ event_type: "audit.http_mutation", status: 200, method: "GET" }, schema)).toBe('$.method should be one of ["POST"], is "GET"');
  });

  it("check statuses, exit codes, headers, JSON and text", () => {
    expect(checkExpect({ status: 404, text: "nope" }, { status: [200, 204] })).toBe("status 404, expected 200 or 204: nope");
    expect(checkExpect({ exitCode: 1, text: "boom" }, { exitCode: 0 })).toBe("exit code 1, expected 0:\nboom");
    expect(checkExpect({ headers: { "x-frame-options": "DENY" } }, { headers: { "X-Frame-Options": "DENY", server: "$absent" } })).toBeUndefined();
    expect(checkExpect({ text: "not json" }, { json: {} })).toBe('expected JSON, got "not json"');
    expect(checkExpect({ text: "probe_success 1" }, { contains: ["probe_success 1"], notContains: ["secret"] })).toBeUndefined();
    expect(checkExpect({ text: "a secret" }, { notContains: ["secret"] })).toBe('contains "secret", which it must not');
    expect(checkExpect({ text: " 1\n" }, { equals: "1" })).toBeUndefined();
  });
});

describe("running a spec", () => {
  const spec: CapabilitySpec = {
    capability: "example",
    title: "t",
    context: "host",
    services: [],
    env: {},
    values: { path: { default: "/shared", django: "/legacy/" } },
    probes: [
      { id: "token", title: "issue a token", kind: "program", program: "issue", stacks: ["gin"], expect: { json: { access: "$string" } }, save: { access: "access" } },
      { id: "use", title: "use it", kind: "http", path: "{v.path}", headers: { authorization: "Bearer {s.access}" }, stacks: ["gin"], retry: { attempts: 3, delayMs: 5 }, expect: { status: 200 } },
      { id: "rotate", title: "rotate", kind: "http", path: "/rotate", pending: { gin: "not built yet" }, expect: { status: 200 } },
      { id: "log", title: "a log line", kind: "log", match: { a: 1 } },
    ],
  };

  it("runs the stack's probes in order, saves values, retries, reports pending and unsupported probes", async () => {
    const calls: string[] = [];
    let attempts = 0;
    const executors: ProbeExecutors = {
      program: async (probe) => {
        calls.push(`program ${probe.program}`);
        return { json: { access: "tok" } };
      },
      http: async (probe) => {
        calls.push(`http ${probe.path} ${probe.headers?.authorization}`);
        attempts += 1;
        return { status: attempts < 2 ? 503 : 200 };
      },
    };
    const result = await runSpec(spec, { stack: "gin", executors, scope: { nonce: "n", project: { name: "p", root: "/p" }, services: {} }, sleep: async () => undefined });
    expect(calls).toEqual(["program issue", "http /shared Bearer tok", "http /shared Bearer tok"]);
    expect(result.status).toBe("partial");
    expect(result.probes.map((probe) => `${probe.id}:${probe.status}`)).toEqual(["token:passed", "use:passed", "rotate:pending", "log:unsupported"]);
    expect(result.probes[2]!.detail).toBe("not built yet");
  });

  it("stops at the first failure with what differed", async () => {
    const executors: ProbeExecutors = { http: async () => ({ status: 500, text: "boom" }), log: async () => ({}) };
    const result = await runSpec(spec, { stack: "django", executors, scope: { nonce: "n", project: { name: "p", root: "/p" }, services: {} }, sleep: async () => undefined });
    expect(result.status).toBe("failed");
    // rotate fails on Django; the log probe after it does not run.
    expect(result.probes).toEqual([expect.objectContaining({ id: "rotate", status: "failed", detail: "status 500, expected 200: boom" })]);
  });

  it("treats an executor's ProbeUnsupportedError as not run here, and a thrown error as a failure", async () => {
    const one: CapabilitySpec = { ...spec, probes: [spec.probes[3]!, { id: "x", title: "x", kind: "http", path: "/" } as Probe] };
    const result = await runSpec(one, {
      stack: "express",
      executors: { log: async () => { throw new ProbeUnsupportedError("logs are the harness's"); }, http: async () => { throw new Error("connection refused"); } },
      scope: { nonce: "n", project: { name: "p", root: "/p" }, services: {} },
    });
    expect(result.probes).toEqual([
      expect.objectContaining({ id: "log", status: "unsupported", detail: "logs are the harness's" }),
      expect.objectContaining({ id: "x", status: "failed", detail: "connection refused" }),
    ]);
  });

  it("reports a probe that reads a value an unsupported probe would have saved as unsupported too, not failed", async () => {
    const chained: CapabilitySpec = {
      ...spec,
      probes: [
        { id: "grant", title: "grant in SQL", kind: "sql", query: "SELECT 'a@b.c'", expect: { equals: "a@b.c" }, save: { email: "output" } },
        { id: "login", title: "log in as them", kind: "http", method: "POST", path: "/login", json: { email: "{s.email}" }, expect: { status: 200 }, save: { token: "token" } },
        { id: "use", title: "use the token", kind: "http", path: "/admin", headers: { authorization: "Bearer {s.token}" }, expect: { status: 200 } },
        { id: "other", title: "an independent probe", kind: "http", path: "/other", expect: { status: 200 } },
        { id: "effect", title: "the grant's effect", kind: "http", path: "/effect", after: ["grant"], expect: { status: 200 } },
      ],
    };
    const paths: string[] = [];
    const result = await runSpec(chained, {
      stack: "express",
      executors: { http: async (probe) => { paths.push(probe.path!); return { status: 200 }; } },
      scope: { nonce: "n", project: { name: "p", root: "/p" }, services: {} },
    });
    expect(paths).toEqual(["/other"]);
    expect(result.status).toBe("partial");
    expect(result.probes.map((probe) => `${probe.id}:${probe.status}`)).toEqual(["grant:unsupported", "login:unsupported", "use:unsupported", "other:passed", "effect:unsupported"]);
    expect(result.probes[2]!.detail).toBe("needs {s.token}, saved by a probe that does not run here");
    expect(result.probes[4]!.detail).toBe("runs after grant, which does not run here");
    expect(validateSpec({ ...chained, probes: [{ ...chained.probes[4]!, after: ["later"] }] })).toEqual(["spec: probes[0]: after must list ids of earlier probes"]);
  });

  it("saves a JWT's signing input, so a probe can replace only the signature, and nothing for a value that is not a JWT", () => {
    const outcome = { json: { token: "aGVhZGVy.cGF5bG9hZA.c2lnbmF0dXJl", pair: { access: "h.p.s" }, opaque: "not-a-jwt", short: "a.b", empty: "a..c", number: 7 } };
    expect(savedValue(outcome, "jwtSigningInput:token")).toBe("aGVhZGVy.cGF5bG9hZA");
    expect(savedValue(outcome, "jwtSigningInput:pair.access")).toBe("h.p");
    for (const path of ["opaque", "short", "empty", "number", "missing"]) expect(savedValue(outcome, `jwtSigningInput:${path}`)).toBeUndefined();
  });

  it("chooses probes by stack and by cloud", () => {
    const terraform = loadSpecs().find((item) => item.capability === "disaster-recovery")!;
    expect(probesForStack(terraform, "gin", "aws").run.map((probe) => probe.id)).toEqual(["replication", "runbook", "validate"]);
    expect(probesForStack(terraform, "gin", "azure").run.map((probe) => probe.id)).toEqual(["replication", "geo-redundant", "runbook", "validate"]);
    const jwt = loadSpecs().find((item) => item.capability === "jwt-auth")!;
    expect(probesForStack(jwt, "express", undefined).pending).toEqual([]);
    expect(probesForStack(jwt, "express", undefined).run.map((probe) => probe.id)).toEqual(expect.arrayContaining(["me-refresh-token", "refresh-rotates", "refresh-reuse", "rotated-access", "revoke", "revoked-refused"]));
    expect(probesForStack(jwt, "gin", undefined).pending).toEqual([]);
  });
});
