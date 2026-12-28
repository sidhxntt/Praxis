import { randomBytes, timingSafeEqual } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import path from "node:path";
import { runExplain } from "../lifecycle/explain";
import { defaultTemplatesRoot } from "../lifecycle/project";
import { loadVerifyProject } from "../verify/project";
import { runVerify } from "../verify/runner";
import type { VerifyOptions } from "../verify/runner";
import { assembleViewData, ViewData } from "./data";
import { renderViewPage } from "./page";

/**
 * The local server behind `praxiflow view`. Like the UI gallery's, it binds
 * 127.0.0.1 only and takes a random token per session; it also refuses any
 * request whose Host is not that address (DNS rebinding) and any POST whose
 * Origin is not the page's. Everything is read-only except POST /api/verify,
 * which runs praxiflow verify --fast with the same engine and streams each
 * step as a Server-Sent Event.
 *
 * Routes: GET / (the page), GET /api/data (everything the page draws),
 * GET /api/explain?path=<project path> (praxiflow explain), POST /api/verify,
 * and GET /fonts/<name> for the two typefaces the package already ships.
 */

export interface ViewServerOptions {
  /** The project root (already resolved). */
  root: string;
  /** 0 or absent: a free port. */
  port?: number;
  praxisVersion: string;
  templatesRoot?: string;
  /** Overrides for tests: the data, and the verify engine's options. */
  data?: () => Promise<ViewData>;
  verify?: Partial<Pick<VerifyOptions, "steps" | "run" | "findExecutable" | "toolReady" | "env" | "signals">>;
}

export interface ViewSession {
  /** http://127.0.0.1:<port>/?session=<token>: opening it gives that browser the session. */
  url: string;
  origin: string;
  token: string;
  port: number;
  close(): Promise<void>;
}

const PAGE_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** The page's typefaces: a fixed list of files inside the package's UI catalog. */
const FONTS: Record<string, { folder: string; prefix: string }> = {
  "/fonts/inter-tight.woff2": { folder: "fonts/inter-tight", prefix: "inter-tight-latin-wght-normal." },
  // Instrument Serif ships once, inside the built gallery, under a hashed name.
  "/fonts/instrument-serif-italic.woff2": { folder: "gallery/_next/static/media", prefix: "instrument-serif-latin-400-italic." },
};

/** A font's bytes, or null when this package does not carry it (the page then uses a system face). */
async function readFont(font: { folder: string; prefix: string }, templatesRoot: string): Promise<Buffer | null> {
  const folder = path.join(templatesRoot, "ui.catalog", ...font.folder.split("/"));
  try {
    const file = (await readdir(folder)).find((name) => name.startsWith(font.prefix) && name.endsWith(".woff2"));
    return file ? await readFile(path.join(folder, file)) : null;
  } catch {
    return null;
  }
}

export async function startViewServer(options: ViewServerOptions): Promise<ViewSession> {
  const token = randomBytes(24).toString("base64url");
  const context: Context = {
    options,
    token,
    origin: "",
    cookie: "",
    verifying: false,
  };
  const server = createServer((request, response) => {
    handle(request, response, context).catch(() => {
      if (!response.headersSent) send(response, 500, "text/plain; charset=utf-8", "Internal server error");
      else response.end();
    });
  });
  // Server-Sent Events keep a response open; close() ends them.
  const open = new Set<ServerResponse>();
  server.on("request", (_request, response: ServerResponse) => {
    open.add(response);
    response.once("close", () => open.delete(response));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;
  context.origin = `http://127.0.0.1:${port}`;
  context.cookie = `praxis_view_${port}`;
  return {
    url: `${context.origin}/?session=${token}`,
    origin: context.origin,
    token,
    port,
    close: () => new Promise<void>((resolve) => {
      for (const response of open) response.end();
      server.close(() => resolve());
      server.closeAllConnections?.();
    }),
  };
}

interface Context {
  options: ViewServerOptions;
  token: string;
  origin: string;
  cookie: string;
  verifying: boolean;
}

async function handle(request: IncomingMessage, response: ServerResponse, context: Context): Promise<void> {
  // DNS rebinding: a page on another name that resolves to 127.0.0.1 sends its own Host.
  if (`http://${request.headers.host ?? ""}` !== context.origin) {
    return send(response, 421, "text/plain; charset=utf-8", "Misdirected request");
  }
  const url = new URL(request.url ?? "/", context.origin);
  const fromQuery = url.searchParams.get("session");
  const presented = fromQuery
    ?? readCookie(request.headers.cookie, context.cookie)
    ?? headerValue(request.headers["x-praxis-session"]);
  if (!sameToken(presented, context.token)) {
    return send(response, 403, "text/plain; charset=utf-8", "Missing or invalid view session. Open the URL praxiflow view printed.");
  }
  const origin = request.headers.origin;
  // A browser names the page that sent a request; only this page may.
  if (origin !== undefined && origin !== context.origin) {
    return send(response, 403, "text/plain; charset=utf-8", "Cross-origin request rejected");
  }
  const fetchSite = headerValue(request.headers["sec-fetch-site"]);
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return send(response, 403, "text/plain; charset=utf-8", "Cross-site request rejected");
  }

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    // The URL carries the token once; the cookie keeps it for this browser only.
    if (fromQuery) response.setHeader("set-cookie", `${context.cookie}=${context.token}; Path=/; HttpOnly; SameSite=Strict`);
    return send(response, 200, "text/html; charset=utf-8", renderViewPage(), PAGE_CSP);
  }
  if (request.method === "GET" && Object.prototype.hasOwnProperty.call(FONTS, url.pathname)) {
    const font = await readFont(FONTS[url.pathname], context.options.templatesRoot ?? defaultTemplatesRoot());
    if (font) return send(response, 200, "font/woff2", font);
  }
  if (request.method === "GET" && url.pathname === "/api/data") {
    const data = await (context.options.data ?? (() => assembleViewData({
      cwd: context.options.root,
      praxisVersion: context.options.praxisVersion,
      templatesRoot: context.options.templatesRoot,
    })))();
    return sendJson(response, 200, data);
  }
  if (request.method === "GET" && url.pathname === "/api/explain") {
    const target = url.searchParams.get("path") ?? "";
    const refusal = refusePath(target);
    if (refusal) return sendJson(response, 400, { ok: false, error: refusal });
    try {
      const report = await runExplain(target, { cwd: context.options.root, base: context.options.root });
      return sendJson(response, 200, report);
    } catch (error) {
      return sendJson(response, 400, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (url.pathname === "/api/verify") {
    if (request.method !== "POST") {
      response.setHeader("allow", "POST");
      return send(response, 405, "text/plain; charset=utf-8", "Method not allowed");
    }
    // The one action: it must come from the page itself.
    if (origin !== context.origin) return send(response, 403, "text/plain; charset=utf-8", "The verify action needs the page's Origin");
    if (context.verifying) return sendJson(response, 409, { ok: false, error: "verify is already running" });
    return streamVerify(response, context);
  }
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("allow", "GET, POST");
    return send(response, 405, "text/plain; charset=utf-8", "Method not allowed");
  }
  return send(response, 404, "text/plain; charset=utf-8", "Not found");
}

/**
 * Why a path asked of explain is refused, or null. Only project-relative
 * paths: no absolute path, no "..", no drive letter, no NUL. explain itself
 * reads only praxis.architecture.json and whether the path exists.
 */
export function refusePath(target: string): string | null {
  if (!target.trim()) return "Pass a project path, such as src/modules/users.";
  if (target.length > 512) return "That path is too long.";
  if (target.includes("\0") || target.includes("\\")) return "Use a project path with forward slashes.";
  if (target.startsWith("/") || /^[A-Za-z]:/.test(target) || path.isAbsolute(target)) return "Pass a path relative to the project root.";
  if (target.split("/").some((part) => part === "..")) return "Paths outside the project are refused.";
  return null;
}

async function streamVerify(response: ServerResponse, context: Context): Promise<void> {
  context.verifying = true;
  response.statusCode = 200;
  setSecurityHeaders(response);
  response.setHeader("content-type", "text/event-stream; charset=utf-8");
  response.setHeader("cache-control", "no-store");
  response.setHeader("connection", "keep-alive");
  response.flushHeaders();
  const event = (name: string, data: unknown) => {
    if (!response.writableEnded) response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    const project = loadVerifyProject(context.options.root);
    const run = await runVerify({
      project,
      fast: true,
      praxisVersion: context.options.praxisVersion,
      ...context.options.verify,
      listener: {
        phaseStarted: (phase) => event("phase", { phase }),
        phaseSkipped: (phase, reason) => event("phase-skipped", { phase, reason }),
        stepFinished: (step, result) => event("step", { ...result, title: step.title, phase: step.phase }),
        stepSkipped: (skipped) => event("step-skipped", skipped),
      },
    });
    event("done", run.report);
  } catch (error) {
    // A missing tool (exit code 3 on the command line) or a project verify cannot read.
    event("error", { message: error instanceof Error ? error.message : String(error) });
  } finally {
    context.verifying = false;
    response.end();
  }
}

function sameToken(candidate: string | null | undefined, token: string): boolean {
  if (!candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return undefined;
}

function setSecurityHeaders(response: ServerResponse, csp = "default-src 'none'; frame-ancestors 'none'"): void {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-security-policy", csp);
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("referrer-policy", "no-referrer");
  response.setHeader("cross-origin-resource-policy", "same-origin");
}

function send(response: ServerResponse, status: number, type: string, body: string | Buffer, csp?: string): void {
  response.statusCode = status;
  setSecurityHeaders(response, csp);
  response.setHeader("content-type", type);
  response.setHeader("cache-control", "no-store");
  response.end(body);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  send(response, status, "application/json; charset=utf-8", JSON.stringify(body));
}
