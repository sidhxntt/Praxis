import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isUiStyleId, supportsUiTemplate, UI_STYLES, UiStyleId } from "./catalog";
import { loadMediaLock, MediaUnavailableError, readMedia } from "./media";

export interface GalleryOptions {
  galleryRoot?: string;
  /** Where the ui.<id> template modules live (their media feeds the live previews). */
  templatesRoot?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** The project's frontend framework: the gallery lists, and accepts, only templates that ship for it. */
  framework?: string;
  /** Also offer the plain starter page, as a button on the gallery (praxiflow templates). */
  starter?: boolean;
}

/** A template, or the plain starter page when the gallery offers it. */
export type GalleryChoice = UiStyleId | "starter";

export interface GallerySession<Choice extends GalleryChoice = UiStyleId> {
  /** Includes the per-session token; opening it lets that browser select a style. */
  url: string;
  selection: Promise<Choice>;
  close(): Promise<void>;
}

const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
] as const);
type StaticPath = "/" | "/index.html";

const NEXT_ASSET_TYPES = new Map([
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".woff2", "font/woff2"],
  [".webp", "image/webp"],
  [".svg", "image/svg+xml"],
] as const);

export function startGallery(options: GalleryOptions & { starter: true }): Promise<GallerySession<GalleryChoice>>;
export function startGallery(options?: GalleryOptions): Promise<GallerySession>;
export async function startGallery(options: GalleryOptions = {}): Promise<GallerySession<any>> {
  const root = path.resolve(
    options.galleryRoot ?? path.resolve(__dirname, "../../templates/ui.catalog/gallery"),
  );
  const templatesRoot = path.resolve(options.templatesRoot ?? path.resolve(root, "../.."));
  const timeoutMs = options.timeoutMs ?? 5 * 60_000;
  // A random token per session. The URL carries it once; the server then sets
  // it as a SameSite=Strict cookie, so only that browser tab can POST /select.
  // Other sites can reach a loopback port, but cannot read or send the token.
  const token = randomBytes(24).toString("base64url");
  let origin = "";
  let selected = false;
  let settled = false;
  let resolveSelection!: (id: GalleryChoice) => void;
  let rejectSelection!: (error: Error) => void;
  const selection = new Promise<GalleryChoice>((resolve, reject) => {
    resolveSelection = resolve;
    rejectSelection = reject;
  });

  const server = createServer(async (request, response) => {
    try {
      await handleRequest(request, response, { root, templatesRoot, token, origin, framework: options.framework, starter: options.starter }, () => selected, (id) => {
        selected = true;
        response.once("finish", () => {
          setTimeout(() => void finish(undefined, id), 20);
        });
      });
    } catch {
      if (!response.headersSent) send(response, 500, "Internal server error");
      else response.destroy();
    }
  });

  const closeServer = (): Promise<void> => new Promise((resolve, reject) => {
    if (!server.listening) return resolve();
    server.close((error) => error ? reject(error) : resolve());
    // close() waits for requests still in flight (a preview loading in the tab),
    // which would leave the terminal waiting after a style was chosen.
    server.closeAllConnections();
  });
  const finish = async (error?: Error, id?: GalleryChoice): Promise<void> => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
    await closeServer();
    if (error) rejectSelection(error);
    else resolveSelection(id!);
  };
  const onAbort = () => void finish(new Error("UI gallery selection cancelled"));
  const timer = setTimeout(
    () => void finish(new Error("UI gallery selection timed out")),
    timeoutMs,
  );
  options.signal?.addEventListener("abort", onAbort, { once: true });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onAbort);
    throw error;
  }
  if (options.signal?.aborted) onAbort();

  const address = server.address();
  if (!address || typeof address === "string") {
    await finish(new Error("UI gallery failed to bind a loopback port"));
    throw new Error("UI gallery failed to bind a loopback port");
  }

  origin = `http://127.0.0.1:${address.port}`;
  return {
    url: `${origin}/?session=${token}`,
    selection,
    close: () => finish(new Error("UI gallery closed before a selection was made")),
  };
}

interface SessionContext {
  root: string;
  templatesRoot: string;
  token: string;
  /** http://127.0.0.1:<port>; every request must be addressed to it. */
  origin: string;
  /** Only templates that ship for this framework are listed and accepted. */
  framework?: string;
  starter?: boolean;
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  context: SessionContext,
  hasSelection: () => boolean,
  select: (id: GalleryChoice) => void,
): Promise<void> {
  const { root, templatesRoot, token } = context;
  // DNS rebinding: a page on another name that resolves to 127.0.0.1 would
  // send its own Host header.
  if (`http://${request.headers.host ?? ""}` !== context.origin) {
    return send(response, 421, "Misdirected request");
  }
  const requestUrl = new URL(request.url ?? "/", context.origin);
  const pathname = requestUrl.pathname;
  const cookieName = `praxis_gallery_${new URL(context.origin).port}`;
  if (request.method === "GET") {
    if (pathname === "/catalog.json") {
      response.setHeader("content-type", "application/json; charset=utf-8");
      response.setHeader("cache-control", "no-store");
      let catalog: string;
      try {
        catalog = await readFile(path.resolve(root, "../catalog.json"), "utf8");
      } catch {
        catalog = JSON.stringify(UI_STYLES);
      }
      if (context.framework !== undefined) {
        const offered = (JSON.parse(catalog) as Array<{ id: string }>)
          .filter((entry) => supportsUiTemplate(entry.id, context.framework));
        catalog = JSON.stringify(offered);
      }
      return send(response, 200, catalog);
    }
    if (/^\/_next\/static\/[a-zA-Z0-9._/-]+$/.test(pathname)) {
      const extension = path.extname(pathname);
      const contentType = NEXT_ASSET_TYPES.get(extension as ".css" | ".js" | ".woff2" | ".webp" | ".svg");
      if (!contentType) return send(response, 404, "Not found");
      const assetPath = path.resolve(root, `.${pathname}`);
      const staticRoot = path.resolve(root, "_next/static");
      if (!assetPath.startsWith(`${staticRoot}${path.sep}`)) return send(response, 404, "Not found");
      try {
        const bytes = await readFile(assetPath);
        response.setHeader("content-type", contentType);
        response.setHeader("cache-control", "public, max-age=31536000, immutable");
        return send(response, 200, bytes);
      } catch {
        return send(response, 404, "Not found");
      }
    }
    const live = pathname.match(/^\/live\/([a-z0-9-]+)\/(?:index\.html)?$/);
    if (live && isUiStyleId(live[1])) {
      try {
        const page = await readFile(path.join(root, "live", live[1], "index.html"));
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.setHeader("cache-control", "no-store");
        return send(response, 200, page, LIVE_CSP);
      } catch {
        return send(response, 404, "Not found");
      }
    }
    const liveAsset = pathname.match(/^\/live\/assets\/([A-Za-z0-9_-]+\.(js|css))$/);
    if (liveAsset) {
      try {
        const bytes = await readFile(path.join(root, "live", "assets", liveAsset[1]));
        response.setHeader("content-type", liveAsset[2] === "js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8");
        response.setHeader("cache-control", "public, max-age=31536000, immutable");
        return send(response, 200, bytes);
      } catch {
        return send(response, 404, "Not found");
      }
    }
    // A template's film and pictures: only files its media.lock.json names, verified against it.
    const media = pathname.match(/^\/templates-media\/([a-z0-9-]+)\/([A-Za-z0-9@._/-]+)$/);
    if (media && isUiStyleId(media[1])) {
      const lock = await loadMediaLock(templatesRoot, media[1]);
      const file = lock?.files.find((item) => item.path === media[2]);
      const type = MEDIA_TYPES[path.extname(media[2])];
      if (!lock || !file || !type) return send(response, 404, "Not found");
      try {
        const bytes = await readMedia(templatesRoot, lock, file);
        response.setHeader("content-type", type);
        response.setHeader("cache-control", "public, max-age=3600");
        return send(response, 200, bytes);
      } catch (error) {
        if (!(error instanceof MediaUnavailableError)) throw error;
        return send(response, 503, "This file needs an internet connection");
      }
    }
    // Whether the film can be had: the preview dialog says so when it shows stills instead.
    const status = pathname.match(/^\/media-status\/([a-z0-9-]+)\.json$/);
    if (status && isUiStyleId(status[1])) {
      response.setHeader("content-type", "application/json; charset=utf-8");
      response.setHeader("cache-control", "no-store");
      return send(response, 200, JSON.stringify({ film: await filmAvailable(templatesRoot, status[1]) }));
    }
    // The templates' self-hosted fonts, from the store every template copies its families from.
    const font = pathname.match(/^\/fonts\/([a-z0-9-]+)\/([a-z0-9-]+\.woff2)$/);
    if (font) {
      try {
        const bytes = await readFile(path.join(templatesRoot, "ui.catalog", "fonts", font[1], font[2]));
        response.setHeader("content-type", "font/woff2");
        response.setHeader("cache-control", "public, max-age=31536000, immutable");
        return send(response, 200, bytes);
      } catch {
        return send(response, 404, "Not found");
      }
    }
    const preview = pathname.match(/^\/previews\/([a-z0-9-]+)-(thumbnail|desktop|mobile)\.webp$/);
    if (preview && isUiStyleId(preview[1])) {
      try {
        const bytes = await readFile(path.join(root, pathname));
        response.setHeader("content-type", "image/webp");
        response.setHeader("cache-control", "public, max-age=31536000, immutable");
        return send(response, 200, bytes);
      } catch {
        return send(response, 404, "Not found");
      }
    }
    const resource = STATIC_FILES.get(pathname as StaticPath);
    if (!resource) return send(response, 404, "Not found");
    const [filename, contentType] = resource;
    response.setHeader("content-type", contentType);
    response.setHeader("cache-control", "no-store");
    if (sameToken(requestUrl.searchParams.get("session"), token)) {
      response.setHeader(
        "set-cookie",
        `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict`,
      );
    }
    const page = await readFile(path.join(root, filename));
    return send(response, 200, context.starter ? page.toString("utf8").replace("</body>", `${STARTER_BUTTON}</body>`) : page);
  }
  if (request.method === "POST" && pathname === "/select") {
    const requestOrigin = request.headers.origin;
    if (requestOrigin !== undefined && requestOrigin !== context.origin) {
      return send(response, 403, "Cross-origin selection rejected");
    }
    const presented = readCookie(request.headers.cookie, cookieName)
      ?? headerValue(request.headers["x-praxis-session"]);
    if (!sameToken(presented, token)) {
      return send(response, 403, "Missing or invalid gallery session");
    }
    if (!(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
      return send(response, 415, "Expected application/json");
    }
    if (hasSelection()) return send(response, 409, "A style has already been selected");
    const body = await readJsonBody(request);
    const id = body && typeof body === "object" ? (body as { id?: unknown }).id : undefined;
    const starter = context.starter === true && id === "starter";
    if (!starter && !isUiStyleId(id)) return send(response, 400, "Invalid UI style");
    if (!starter && context.framework !== undefined && !supportsUiTemplate(id as UiStyleId, context.framework)) {
      return send(response, 400, "This UI style does not ship for the project's framework");
    }
    select(id as GalleryChoice);
    return send(response, 204, "");
  }
  if (request.method !== "GET" && request.method !== "POST") {
    response.setHeader("allow", "GET, POST");
    return send(response, 405, "Method not allowed");
  }
  send(response, 404, "Not found");
}

function sameToken(candidate: string | undefined | null, token: string): boolean {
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

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += value.length;
    if (size > 8_192) throw new Error("selection payload too large");
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return undefined;
  }
}

// The starter page has no preview, so it is a button over the built gallery rather than a card.
const STARTER_BUTTON = `<script>addEventListener("load",()=>{const b=document.createElement("button");b.type="button";b.id="praxis-starter";b.textContent="Use the plain starter page";b.style.cssText="position:fixed;left:16px;bottom:16px;z-index:40;padding:12px 18px;border-radius:999px;border:1px solid #fff;background:#111;color:#fff;font:500 14px system-ui,sans-serif;cursor:pointer";b.onclick=async()=>{b.disabled=true;let ok=false;try{ok=(await fetch("/select",{method:"POST",headers:{"content-type":"application/json"},body:'{"id":"starter"}'})).ok}catch{}b.textContent=ok?"Starter page selected. You can close this tab.":"Praxis is no longer waiting"};document.body.appendChild(b)})</script>`;
const GALLERY_CSP = "default-src 'self'; img-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; frame-src 'self'";
// The live previews render each template exactly as it ships, with its self-hosted
// fonts served from /fonts/; nothing may leave the machine.
const LIVE_CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'self'";
const MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".mp4": "video/mp4",
};

/** Tries the template's smallest file outside the package; a template without one has nothing to miss. */
async function filmAvailable(templatesRoot: string, id: string): Promise<boolean> {
  const lock = await loadMediaLock(templatesRoot, id);
  const probe = lock?.files.filter((file) => !file.essential).sort((a, b) => a.size - b.size)[0];
  if (!lock || !probe) return true;
  return readMedia(templatesRoot, lock, probe).then(() => true, () => false);
}

function send(response: ServerResponse, status: number, body: string | Buffer, csp = GALLERY_CSP): void {
  response.statusCode = status;
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("content-security-policy", csp);
  response.end(body);
}
