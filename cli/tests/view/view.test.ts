import { request as httpRequest } from "node:http";
import { appendFile, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { exitCodeFor } from "../../src/cli/exitCodes";
import { assembleViewData, envNames, routeGroups, snapshotOf, ViewData } from "../../src/view/data";
import { History, projectId } from "../../src/view/history";
import { refusePath, startViewServer, ViewSession } from "../../src/view/server";
import { ProjectNotFoundError } from "../../src/lifecycle/project";
import { runViewCommand } from "../../src/view/command";
import type { VerifyStep } from "../../src/verify/types";
import { cleanupScratch, generate, scratch, VERSION } from "../lifecycle/helpers";

/**
 * praxiflow view: the data it assembles from the existing commands, and the
 * loopback server's guards (token, Host, Origin, paths, env values).
 */

const SECRET = "view-test-secret-value-5f2c";

const express = () => validateConfig({
  schemaVersion: 4,
  name: "api",
  shape: "backend",
  packageManager: "npm",
  backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
});
const convex = () => validateConfig({
  schemaVersion: 4,
  name: "app",
  shape: "backend",
  packageManager: "npm",
  backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
});
const supabase = () => validateConfig({
  schemaVersion: 4,
  name: "desk",
  shape: "backend",
  packageManager: "npm",
  backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
});
const frontend = () => validateConfig({
  schemaVersion: 4,
  name: "site",
  shape: "frontend",
  packageManager: "npm",
  frontend: { framework: "vite", language: "typescript" },
});

let expressRoot: string;
let expressData: ViewData;

/** Every file under root with its modification time: view must change none. */
async function snapshot(root: string): Promise<Map<string, number>> {
  const files = new Map<string, number>();
  const walk = async (folder: string) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(full);
      else files.set(path.relative(root, full), (await stat(full)).mtimeMs);
    }
  };
  await walk(root);
  return files;
}

beforeAll(async () => {
  expressRoot = await generate(express());
  // A .env that sets one variable, with a value that must never be served.
  await writeFile(path.join(expressRoot, ".env"), `DATABASE_URL=postgres://${SECRET}@db/app\nJWT_SIGNING_KEY=${SECRET}\n`);
  // One architecture violation and one edited file.
  await writeFile(path.join(expressRoot, "src/modules/auth/leak.ts"), "export const flag = process.env.DEBUG_FLAG;\n");
  await appendFile(path.join(expressRoot, "src/modules/auth/errors.ts"), "\n// edited\n");
  expressData = await assembleViewData({ cwd: expressRoot, praxisVersion: VERSION });
}, 120_000);

afterAll(cleanupScratch);

describe("view data", () => {
  it("draws an Express project from the record, doctor --architecture, the fingerprints and the contract", () => {
    const data = expressData;
    expect(data.kind).toBe("server");
    expect(data.stack).toBe("TypeScript + Express");
    expect(data.architecture.record).toBe(true);
    expect(data.architecture.layers.map((layer) => layer.id)).toEqual(["root", "config", "platform", "http", "modules", "jobs", "db", "tests"]);
    expect(data.architecture.edges).toContainEqual({ from: "platform", to: "config", publicOnly: false });
    expect(data.architecture.edges).toContainEqual({ from: "modules", to: "modules", publicOnly: true });
    expect(data.architecture.modules?.features).toContain("auth");
    expect(data.architecture.violations).toContainEqual(expect.objectContaining({
      file: "src/modules/auth/leak.ts",
      line: 1,
      rule: "env-outside-config",
      layer: "modules",
      severity: "error",
    }));
    expect(data.health.fingerprints).toBe("valid");
    expect(data.health.files.edited).toEqual(["src/modules/auth/errors.ts"]);
    expect(data.health.files.untouched).toBe(data.health.files.tracked - 1);
    expect(data.health.problems.every((problem) => problem.code !== "architecture")).toBe(true);
    expect(data.api.contract).toBe("openapi/openapi.yaml");
    const health = data.api.groups.find((group) => group.name === "health");
    expect(health?.routes.map((route) => `${route.method} ${route.path}`)).toContain("GET /api/v1/health/live");
    expect(data.api.groups.find((group) => group.name === "auth")?.routes.length).toBeGreaterThan(0);
    expect(data.api.envFiles).toEqual([".env"]);
    const variables = data.api.env.flatMap((group) => group.variables);
    expect(variables).toContainEqual({ name: "DATABASE_URL", inEnv: true });
    expect(variables).toContainEqual({ name: "JWT_SIGNING_KEY", inEnv: true });
    expect(variables).toContainEqual({ name: "PORT", inEnv: false });
    expect(data.api.env.map((group) => group.module)).toContain("auth.jwt");
  });

  it("describes each feature by its folder: files, routes, findings and changes", () => {
    const auth = expressData.features.find((feature) => feature.name === "auth");
    expect(auth).toMatchObject({ path: "src/modules/auth", findings: 1, changed: 2, functions: [], commits: 0, lastChange: null });
    expect(auth?.tests).toBeGreaterThan(0);
    // GET /me is under another path and tag, but auth's routes.ts serves it.
    expect(auth?.routes).toContainEqual({ method: "GET", path: "/api/v1/me" });
    const live = expressData.api.groups.flatMap((group) => group.routes).find((route) => route.path.endsWith("/health/live"));
    expect(live?.feature).toBeNull();
  });

  it("carries what status, diff, upgrade and the configuration say", () => {
    const data = expressData;
    expect(data.next.command).toBe("praxiflow doctor --architecture");
    expect(data.next.reason).toMatch(/^1 place breaks/);
    expect(data.facts).toContainEqual({ label: "Sign-in", value: "jwt" });
    expect(data.changes.entries).toContainEqual({ path: "src/modules/auth/leak.ts", status: "added", additions: 1, deletions: 0, binary: false, secret: false });
    expect(data.changes.entries).toContainEqual(expect.objectContaining({ path: "src/modules/auth/errors.ts", status: "modified" }));
    expect(JSON.stringify(data.changes)).not.toContain("DEBUG_FLAG");
    expect(data.agentFiles).toMatchObject({ available: true, stale: [] });
    expect(data.addable.generators.some((command) => command.startsWith("praxiflow add resource"))).toBe(true);
    expect(data.upgrade).toMatchObject({ available: false, to: VERSION });
    expect(snapshotOf(data)).toMatchObject({ findings: 1, edited: 1, features: data.features.length });
  });

  it("never carries an environment value", () => {
    expect(JSON.stringify(expressData)).not.toContain(SECRET);
  });

  it("shows what applies to a serverless project and says why there are no routes", async () => {
    const data = await assembleViewData({ cwd: await generate(convex()), praxisVersion: VERSION });
    expect(data.kind).toBe("serverless");
    expect(data.architecture.record).toBe(true);
    expect(data.architecture.layers.length).toBeGreaterThan(0);
    expect(data.api.contract).toBeNull();
    expect(data.api.groups).toEqual([]);
    expect(data.api.note).toMatch(/Convex has no OpenAPI contract/);
    expect(data.api.functions).toContainEqual(expect.objectContaining({ name: "notes/queries:list", kind: "query", feature: "notes", file: "convex/notes/queries.ts" }));
    expect(data.api.functions.map((fn) => fn.kind)).toEqual(expect.arrayContaining(["mutation", "action", "HTTP route", "scheduled job"]));
    expect(data.api.tables).toContain("notes");
    expect(data.features.find((feature) => feature.name === "notes")?.functions).toContain("notes/queries:list");
  }, 60_000);

  it("finds the Convex functions of a full-stack project", async () => {
    const root = await generate(validateConfig({
      schemaVersion: 4,
      name: "app",
      shape: "fullstack",
      packageManager: "npm",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
      frontend: { framework: "vite", language: "typescript" },
    }));
    const data = await assembleViewData({ cwd: root, praxisVersion: VERSION });
    const list = data.api.functions.find((fn) => fn.name === "notes/queries:list");
    expect(list?.feature).toBe("notes");
    expect((await stat(path.join(root, list?.file ?? "missing"))).isFile()).toBe(true);
  }, 60_000);

  it("lists Edge Functions with who may call them, and the tables, on Supabase", async () => {
    const data = await assembleViewData({ cwd: await generate(supabase()), praxisVersion: VERSION });
    expect(data.api.functions).toContainEqual(expect.objectContaining({ name: "health", kind: "Edge Function", access: "open: verify_jwt = false", file: "supabase/functions/health/index.ts" }));
    expect(data.api.tables.length).toBeGreaterThan(0);
  }, 60_000);

  it("shows doctor for a frontend-only project and says there are no layers or routes", async () => {
    const data = await assembleViewData({ cwd: await generate(frontend()), praxisVersion: VERSION });
    expect(data.kind).toBe("frontend");
    expect(data.stack).toBe("Frontend only");
    expect(data.architecture.layers).toEqual([]);
    expect(data.architecture.note).toMatch(/frontend-only/i);
    expect(data.api.note).toMatch(/no API of its own/);
    expect(data.health.fingerprints).toBe("valid");
  }, 60_000);

  it("writes nothing in the project", async () => {
    const before = await snapshot(expressRoot);
    await assembleViewData({ cwd: expressRoot, praxisVersion: VERSION });
    expect(await snapshot(expressRoot)).toEqual(before);
  }, 60_000);

  it("is deterministic", async () => {
    expect(await assembleViewData({ cwd: expressRoot, praxisVersion: VERSION })).toEqual(expressData);
  }, 60_000);

  it("refuses to run outside a project with exit code 2", async () => {
    const outside = await scratch("praxis-view-outside-");
    await expect(assembleViewData({ cwd: outside })).rejects.toBeInstanceOf(ProjectNotFoundError);
    const error = await runLifecycleCommand("view", ["--no-open"], { write: () => {}, cwd: outside }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProjectNotFoundError);
    expect(exitCodeFor(error)).toBe(2);
    expect((error as Error).message).toMatch(/is not a Praxis project/);
  });

  it("reads names, not values, from .env files and groups routes by tag", () => {
    expect([...envNames(`# comment\nexport A=1\nB = two\n bad line\nC=\n`)]).toEqual(["A", "B", "C"]);
    expect(routeGroups({
      paths: {
        "/a": { get: { tags: ["alpha"], operationId: "getA" }, post: { summary: "Make" } },
        "/b/x": { delete: {} },
      },
    })).toEqual([
      { name: "a", routes: [{ method: "POST", path: "/a", operationId: null, summary: "Make" }] },
      { name: "alpha", routes: [{ method: "GET", path: "/a", operationId: "getA", summary: null }] },
      { name: "b", routes: [{ method: "DELETE", path: "/b/x", operationId: null, summary: null }] },
    ]);
  });

  it("refuses paths outside the project", () => {
    for (const bad of ["", "/etc/passwd", "../secret", "src/../../x", "C:/x", "a\\b", "a\0b"]) expect(refusePath(bad), bad).not.toBeNull();
    expect(refusePath("src/modules/auth")).toBeNull();
  });
});

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function fetchRaw(session: ViewSession, pathname: string, options: { method?: string; headers?: Record<string, string> } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: "127.0.0.1",
      port: session.port,
      path: pathname,
      method: options.method ?? "GET",
      headers: { host: `127.0.0.1:${session.port}`, ...options.headers },
    }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end();
  });
}

describe("view server", () => {
  let session: ViewSession;
  let history: History;
  const steps: VerifyStep[] = [
    { id: "static.one", title: "first check", phase: "static", run: async () => ({ ok: true, findings: [] }) },
    {
      id: "static.two",
      title: "second check",
      phase: "static",
      run: async () => ({ ok: false, findings: [{ file: "src/a.ts", line: 3, rule: "x/y", message: "broken", fix: "mend it" }] }),
    },
  ];
  const withToken = (pathname: string) => `${pathname}${pathname.includes("?") ? "&" : "?"}session=${session.token}`;

  beforeAll(async () => {
    history = new History(await scratch("praxis-view-history-"), true);
    session = await startViewServer({ root: expressRoot, port: 0, praxisVersion: VERSION, history, verify: { steps, findExecutable: () => "/bin/true", toolReady: () => ({ ok: true, detail: "" }) } });
  });
  afterAll(() => session.close());

  it("binds 127.0.0.1 on a free port and prints a URL with the token", () => {
    expect(session.origin).toBe(`http://127.0.0.1:${session.port}`);
    expect(session.port).toBeGreaterThan(0);
    expect(session.url).toBe(`${session.origin}/?session=${session.token}`);
    expect(session.token.length).toBeGreaterThanOrEqual(32);
  });

  it("serves every endpoint with the token", async () => {
    const page = await fetchRaw(session, withToken("/"));
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toMatch(/text\/html/);
    const policy = String(page.headers["content-security-policy"]);
    expect(policy).toMatch(/default-src 'none'/);
    // Its own inline scripts run by hash; any other does not.
    expect(/script-src ([^;]+)/.exec(policy)?.[1]).toMatch(/^'self'(?: 'sha256-[A-Za-z0-9+/=]+')+$/);
    expect(page.body).not.toMatch(/(?:src|href)="(?:https?:)?\/\//);
    const assets = [...page.body.matchAll(/(?:src|href)="(\/_next\/[^"]+)"/g)].map((match) => match[1]);
    expect(assets.length).toBeGreaterThan(0);
    for (const asset of new Set(assets)) {
      expect((await fetchRaw(session, withToken(asset))).status, asset).toBe(200);
      expect((await fetchRaw(session, asset)).status, asset).toBe(403);
    }
    expect(page.headers["set-cookie"]?.[0]).toMatch(/HttpOnly; SameSite=Strict/);
    const data = await fetchRaw(session, withToken("/api/data"));
    expect(data.status).toBe(200);
    expect(JSON.parse(data.body)).toMatchObject({ schemaVersion: 2, kind: "server" });
    const explained = await fetchRaw(session, withToken("/api/explain?path=src/modules/auth"));
    expect(explained.status).toBe(200);
    expect(JSON.parse(explained.body)).toMatchObject({ ok: true, path: "src/modules/auth", layer: { id: "modules" } });
    // The cookie the page set works in place of the query.
    const cookie = String(page.headers["set-cookie"]?.[0]).split(";")[0];
    expect((await fetchRaw(session, "/api/data", { headers: { cookie } })).status).toBe(200);
  }, 60_000);

  it("streams verify --fast step by step as Server-Sent Events", async () => {
    const reply = await fetchRaw(session, withToken("/api/verify"), { method: "POST", headers: { origin: session.origin } });
    expect(reply.status).toBe(200);
    expect(reply.headers["content-type"]).toMatch(/text\/event-stream/);
    const events = reply.body.trim().split("\n\n").map((chunk) => ({
      name: /^event: (.+)$/m.exec(chunk)?.[1],
      data: JSON.parse(/^data: (.+)$/m.exec(chunk)?.[1] ?? "null"),
    }));
    expect(events.map((event) => event.name)).toEqual(["phase", "step", "step", "done"]);
    expect(events[1].data).toMatchObject({ id: "static.one", ok: true, title: "first check" });
    expect(events[2].data).toMatchObject({ id: "static.two", ok: false, findings: [{ rule: "x/y" }] });
    expect(events[3].data).toMatchObject({ ok: false });
  });

  it("remembers what it read and each verify run, outside the project", async () => {
    const before = await snapshot(expressRoot);
    expect((await fetchRaw(session, withToken("/api/data"))).status).toBe(200);
    expect((await fetchRaw(session, withToken("/api/verify"), { method: "POST", headers: { origin: session.origin } })).status).toBe(200);
    const reply = JSON.parse((await fetchRaw(session, withToken("/api/history"))).body);
    expect(reply.enabled).toBe(true);
    // The project did not change, so looking again adds nothing.
    expect(reply.snapshots).toHaveLength(1);
    expect(reply.snapshots[0]).toMatchObject({ findings: 1, edited: 1 });
    expect(reply.runs.at(-1)).toMatchObject({
      source: "view",
      fast: true,
      ok: false,
      steps: [{ id: "static.one", title: "first check", ok: true, findings: 0 }, { id: "static.two", ok: false, findings: 1 }],
    });
    expect(await snapshot(expressRoot)).toEqual(before);
    const kept = (await Promise.all((await readdir(history.folder)).map((file) => readFile(path.join(history.folder, file), "utf8")))).join("");
    // Counts only: no finding text and no value.
    for (const text of ["broken", "mend it", "src/a.ts", SECRET]) expect(kept).not.toContain(text);
  }, 60_000);

  it("shows another known project by its id, and no other folder", async () => {
    const other = await generate(convex());
    const unknown = await generate(frontend());
    await history.sawProject({ root: other, name: "app", stack: "Convex" });
    const listed = JSON.parse((await fetchRaw(session, withToken("/api/projects"))).body);
    expect(listed.current).toBe(projectId(expressRoot));
    expect(listed.projects.map((project: { id: string }) => project.id).sort()).toEqual([projectId(expressRoot), projectId(other)].sort());
    const data = await fetchRaw(session, withToken(`/api/data?project=${projectId(other)}`));
    expect(JSON.parse(data.body)).toMatchObject({ backend: "convex" });
    const explained = await fetchRaw(session, withToken(`/api/explain?path=convex/notes&project=${projectId(other)}`));
    expect(JSON.parse(explained.body)).toMatchObject({ feature: { name: "notes" } });
    for (const id of [projectId(unknown), encodeURIComponent(unknown), encodeURIComponent("../.."), "0"]) {
      for (const route of ["/api/data", "/api/history", "/api/explain?path=src"]) {
        expect((await fetchRaw(session, withToken(`${route}${route.includes("?") ? "&" : "?"}project=${id}`))).status, `${route} ${id}`).toBe(404);
      }
      expect((await fetchRaw(session, withToken(`/api/verify?project=${id}`), { method: "POST", headers: { origin: session.origin } })).status).toBe(404);
    }
  }, 60_000);

  it("says why a project cannot be read", async () => {
    const broken = await startViewServer({ root: expressRoot, praxisVersion: VERSION, data: async () => { throw new Error("no such thing"); } });
    try {
      const reply = await fetchRaw(broken, `/api/data?session=${broken.token}`);
      expect(reply.status).toBe(500);
      expect(JSON.parse(reply.body)).toEqual({ ok: false, error: "no such thing" });
    } finally {
      await broken.close();
    }
  });

  it("rejects a request without the token or with a wrong one", async () => {
    expect((await fetchRaw(session, "/")).status).toBe(403);
    for (const route of ["/api/data", "/api/history", "/api/projects"]) expect((await fetchRaw(session, route)).status, route).toBe(403);
    expect((await fetchRaw(session, "/api/data?session=wrong")).status).toBe(403);
    expect((await fetchRaw(session, "/api/data", { headers: { cookie: `praxis_view_${session.port}=wrong` } })).status).toBe(403);
    expect((await fetchRaw(session, "/api/verify", { method: "POST", headers: { origin: session.origin } })).status).toBe(403);
  });

  it("rejects a foreign Host (DNS rebinding) and a foreign Origin", async () => {
    expect((await fetchRaw(session, withToken("/api/data"), { headers: { host: `evil.example:${session.port}` } })).status).toBe(421);
    expect((await fetchRaw(session, withToken("/api/data"), { headers: { host: `localhost:${session.port}` } })).status).toBe(421);
    expect((await fetchRaw(session, withToken("/api/data"), { headers: { origin: "http://evil.example" } })).status).toBe(403);
    expect((await fetchRaw(session, withToken("/api/data"), { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    expect((await fetchRaw(session, withToken("/api/verify"), { method: "POST", headers: { origin: "http://evil.example" } })).status).toBe(403);
    // The action needs the page's own Origin, not just the token.
    expect((await fetchRaw(session, withToken("/api/verify"), { method: "POST" })).status).toBe(403);
    expect((await fetchRaw(session, withToken("/api/verify"))).status).toBe(405);
  });

  it("refuses path traversal in explain and serves no other file", async () => {
    for (const bad of ["../../etc/passwd", "/etc/passwd", "src/../../x", "..%2F..%2Fetc%2Fpasswd"]) {
      const reply = await fetchRaw(session, withToken(`/api/explain?path=${bad}`));
      expect(reply.status, bad).toBe(400);
      expect(reply.body).not.toContain("root:");
    }
    for (const file of ["/.env", "/praxis.config.json", "/../.env", "/src/server.ts", "/index.html/../../catalog.json", "/_next/static/chunks/missing.js", "/_next/static/%2e%2e/%2e%2e/catalog.json"]) {
      expect((await fetchRaw(session, withToken(file))).status, file).toBe(404);
    }
  });

  it("never sends an environment value in any response", async () => {
    const paths = ["/", "/api/data", "/api/history", "/api/projects", "/api/explain?path=.env", "/api/explain?path=src/config"];
    for (const pathname of paths) expect((await fetchRaw(session, withToken(pathname))).body, pathname).not.toContain(SECRET);
  }, 60_000);
});

describe("praxiflow view", () => {
  it("prints the URL, opens the browser unless --no-open and stops cleanly", async () => {
    const lines: string[] = [];
    const opened: string[] = [];
    let url = "";
    const code = await runViewCommand({ open: true }, {
      write: (text) => lines.push(text),
      cwd: path.join(expressRoot, "src"),
      praxisVersion: VERSION,
      openBrowser: async (link) => (opened.push(link), true),
      stopped: async (session) => {
        url = session.url;
        const reply = await fetchRaw(session, `/?session=${session.token}`);
        expect(reply.status).toBe(200);
      },
    });
    expect(code).toBe(0);
    expect(opened).toEqual([url]);
    expect(lines.join("\n")).toContain(url);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?session=/);
  }, 60_000);

  it("refuses a bad --port with exit code 2", async () => {
    const error = await runViewCommand({ open: false, port: "99999" }, { write: () => {}, cwd: expressRoot }).catch((caught: unknown) => caught);
    expect(exitCodeFor(error)).toBe(2);
  });

  it("says when the port is taken (exit code 3)", async () => {
    const holder = await startViewServer({ root: expressRoot, praxisVersion: VERSION });
    try {
      const error = await runViewCommand({ open: false, port: String(holder.port) }, { write: () => {}, cwd: expressRoot }).catch((caught: unknown) => caught);
      expect((error as Error).message).toMatch(/in use/);
      expect(exitCodeFor(error)).toBe(3);
    } finally {
      await holder.close();
    }
  });
});
