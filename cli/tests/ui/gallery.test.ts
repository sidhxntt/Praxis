import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { connect, type AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
import { startGallery } from "../../src/ui/gallery";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

async function galleryRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-gallery-"));
  roots.push(root);
  await mkdir(root, { recursive: true });
  await mkdir(path.join(root, "_next", "static", "chunks"), { recursive: true });
  await Promise.all([
    writeFile(path.join(root, "index.html"), "<!doctype html><title>Gallery</title><script src=\"/_next/static/chunks/app.js\"></script>"),
    writeFile(path.join(root, "_next", "static", "chunks", "app.js"), "void 0;"),
  ]);
  return root;
}

describe("loopback UI gallery", () => {
  it("binds a random loopback port and serves only allowlisted gallery resources", async () => {
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 2_000,
    });
    const url = new URL(session.url);
    expect(url.hostname).toBe("127.0.0.1");
    expect(Number(url.port)).toBeGreaterThan(0);
    expect(await (await fetch(session.url)).text()).toContain("Gallery");
    expect(await (await fetch(`${base(session)}_next/static/chunks/app.js`)).text())
      .toBe("void 0;");
    expect(await fetch(`${base(session)}_next/static/../index.html`))
      .toMatchObject({ status: 404 });
    const catalog = await (await fetch(`${base(session)}catalog.json`)).json();
    expect(catalog).toHaveLength(UI_STYLE_IDS.length);
    expect(await fetch(`${base(session)}../package.json`)).toMatchObject({ status: 404 });
    expect(await fetch(`${base(session)}%2e%2e%2fpackage.json`)).toMatchObject({ status: 404 });
    expect(await fetch(`${base(session)}_next/static/chunks/app.js`, { method: "PUT" }))
      .toMatchObject({ status: 405 });
    await session.close();
    await expect(session.selection).rejects.toThrow("closed");
  });

  it("accepts one valid selection, rejects invalid IDs, and closes its listener", async () => {
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 2_000,
    });
    expect(await post(session, "not-a-style")).toMatchObject({ status: 400 });
    expect(await post(session, "omni")).toMatchObject({ status: 204 });
    expect(await session.selection).toBe("omni");
    await expect(fetch(session.url)).rejects.toThrow();
  });

  it("returns the selection at once while the browser still holds a connection open", async () => {
    const session = await startGallery({ galleryRoot: await galleryRoot(), timeoutMs: 2_000 });
    // A request that never finishes, as a preview still loading in the tab would be.
    const busy = connect(Number(new URL(session.url).port), "127.0.0.1");
    busy.on("error", () => undefined);
    await new Promise((resolve) => busy.once("connect", resolve));
    await new Promise((resolve) => busy.write("GET / HTTP/1.1\r\n", resolve));
    try {
      expect(await post(session, "omni")).toMatchObject({ status: 204 });
      expect(await session.selection).toBe("omni");
    } finally {
      busy.destroy();
    }
  }, 5_000);

  it("serves only catalog-declared preview filenames", async () => {
    const session = await startGallery({ timeoutMs: 2_000 });
    const preview = await fetch(`${base(session)}previews/omni-thumbnail.webp`);
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toBe("image/webp");
    expect((await preview.arrayBuffer()).byteLength).toBeGreaterThan(1_000);
    expect(await fetch(`${base(session)}previews/not-a-style-thumbnail.webp`))
      .toMatchObject({ status: 404 });
    expect(await fetch(`${base(session)}previews/omni-secret.webp`))
      .toMatchObject({ status: 404 });
    await session.close();
    await expect(session.selection).rejects.toThrow("closed");
  });

  it("lets the browser cache an asset for good only when it was found", async () => {
    const session = await startGallery({ galleryRoot: await galleryRoot(), timeoutMs: 2_000 });
    expect((await fetch(`${base(session)}_next/static/chunks/app.js`)).headers.get("cache-control")).toContain("immutable");
    for (const missing of [
      "_next/static/chunks/missing.js",
      "previews/omni-thumbnail.webp",
      "live/omni/",
      "live/assets/missing.js",
      "fonts/inter-tight/missing.woff2",
    ]) {
      const response = await fetch(`${base(session)}${missing}`);
      expect(response.status, missing).toBe(404);
      expect(response.headers.get("cache-control"), missing).toBeNull();
      expect(response.headers.get("content-type"), missing).toBeNull();
    }
    await session.close();
    await expect(session.selection).rejects.toThrow("closed");
  });

  it("serves live previews, their scripts and fonts, and nothing else", async () => {
    const root = await galleryRoot();
    const templates = await mkdtemp(path.join(os.tmpdir(), "praxis-gallery-templates-"));
    roots.push(templates);
    await mkdir(path.join(root, "live", "omni"), { recursive: true });
    await mkdir(path.join(root, "live", "assets"), { recursive: true });
    await writeFile(path.join(root, "live", "omni", "index.html"), "<!doctype html><title>Omni live</title>");
    await writeFile(path.join(root, "live", "assets", "omni-abc.js"), "void 1;");
    const fonts = path.join(templates, "ui.catalog", "fonts", "inter-tight");
    await mkdir(fonts, { recursive: true });
    await writeFile(path.join(fonts, "inter-tight-latin-wght-normal.woff2"), Buffer.from([4, 5, 6]));
    await writeFile(path.join(fonts, "LICENSE.txt"), "licence");
    const session = await startGallery({ galleryRoot: root, templatesRoot: templates, timeoutMs: 2_000 });

    const page = await fetch(`${base(session)}live/omni/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Omni live");
    expect(page.headers.get("content-security-policy")).toContain("font-src 'self' data:;");
    expect(page.headers.get("content-security-policy")).not.toMatch(/googleapis|gstatic/);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
    expect((await fetch(session.url)).headers.get("content-security-policy")).not.toContain("googleapis");
    expect(await (await fetch(`${base(session)}live/assets/omni-abc.js`)).text()).toBe("void 1;");
    const font = await fetch(`${base(session)}fonts/inter-tight/inter-tight-latin-wght-normal.woff2`);
    expect(font.headers.get("content-type")).toBe("font/woff2");
    expect(Buffer.from(await font.arrayBuffer())).toEqual(Buffer.from([4, 5, 6]));

    for (const blocked of [
      "fonts/inter-tight/LICENSE.txt",
      "fonts/inter-tight/missing.woff2",
      "fonts/inter-tight/..%2f..%2fmanifest.woff2",
      "live/not-a-style/",
      "live/omni/secret.html",
      "live/assets/x.html",
    ]) {
      expect((await fetch(`${base(session)}${blocked}`)).status, blocked).toBe(404);
    }
    await session.close();
    await expect(session.selection).rejects.toThrow("closed");
  });

  describe("the templates' media", () => {
    const bytes = { still: Buffer.from("the still"), film: Buffer.from("one frame of film") };
    const entry = (file: string, contents: Buffer) => ({ path: file, size: contents.length, sha256: createHash("sha256").update(contents).digest("hex") });
    const environment = { ...process.env };
    let cache: string;
    let source: string;

    async function mediaSession(base: string | null = null) {
      const templates = await mkdtemp(path.join(os.tmpdir(), "praxis-gallery-media-"));
      roots.push(templates);
      cache = path.join(templates, "cache");
      source = path.join(templates, "source");
      process.env.PRAXIS_CACHE_DIR = cache;
      delete process.env.PRAXIS_MEDIA_BASE;
      const essentials = path.join(templates, "ui.omni/files/shared/public/templates-media/omni");
      await mkdir(essentials, { recursive: true });
      await mkdir(path.join(source, "omni/film"), { recursive: true });
      await writeFile(path.join(essentials, "still.webp"), bytes.still);
      await writeFile(path.join(source, "omni/film/000.webp"), bytes.film);
      await writeFile(path.join(source, "omni/secret.webp"), "not in the lock");
      await writeFile(path.join(templates, "ui.omni/media.lock.json"), JSON.stringify({
        version: 1, template: "omni", base,
        files: [{ ...entry("still.webp", bytes.still), essential: true }, entry("film/000.webp", bytes.film)],
      }));
      return startGallery({ galleryRoot: await galleryRoot(), templatesRoot: templates, timeoutMs: 5_000 });
    }
    afterEach(() => { process.env = { ...environment }; });

    it("serves the packaged stills, and says when the film cannot be had", async () => {
      const session = await mediaSession();
      const still = await fetch(`${base(session)}templates-media/omni/still.webp`);
      expect(still.headers.get("content-type")).toBe("image/webp");
      expect(Buffer.from(await still.arrayBuffer())).toEqual(bytes.still);
      expect((await fetch(`${base(session)}templates-media/omni/film/000.webp`)).status).toBe(503);
      expect(await (await fetch(`${base(session)}media-status/omni.json`)).json()).toEqual({ film: false });
      await session.close();
      await expect(session.selection).rejects.toThrow("closed");
    });

    it("reads PRAXIS_MEDIA_BASE, serves only what the lock names, and never bytes that differ from it", async () => {
      const session = await mediaSession();
      process.env.PRAXIS_MEDIA_BASE = source;
      expect(Buffer.from(await (await fetch(`${base(session)}templates-media/omni/film/000.webp`)).arrayBuffer())).toEqual(bytes.film);
      expect(await (await fetch(`${base(session)}media-status/omni.json`)).json()).toEqual({ film: true });
      for (const blocked of ["omni/secret.webp", "omni/film/001.webp", "omni/film/..%2fsecret.webp", "omni/%2e%2e/secret.webp", "not-a-style/still.webp"]) {
        expect((await fetch(`${base(session)}templates-media/${blocked}`)).status, blocked).toBe(404);
      }
      await writeFile(path.join(source, "omni/film/000.webp"), "one frame of FILM");
      expect((await fetch(`${base(session)}templates-media/omni/film/000.webp`)).status).toBe(503);
      await session.close();
      await expect(session.selection).rejects.toThrow("closed");
    });

    it("downloads from the lock's address once, then answers from the per-user cache", async () => {
      let requests = 0;
      const remote = createServer((_request, response) => { requests += 1; response.end(bytes.film); });
      await new Promise<void>((resolve) => remote.listen(0, "127.0.0.1", resolve));
      const session = await mediaSession(`http://127.0.0.1:${(remote.address() as AddressInfo).port}/omni/`);
      const get = async () => Buffer.from(await (await fetch(`${base(session)}templates-media/omni/film/000.webp`)).arrayBuffer());
      expect(await Promise.all([get(), get(), get()])).toEqual([bytes.film, bytes.film, bytes.film]);
      expect(requests).toBe(1);
      await new Promise((resolve) => remote.close(resolve));
      expect(await get()).toEqual(bytes.film);
      // A damaged cache entry is not served; without the network that is the end of it.
      const { sha256 } = entry("", bytes.film);
      await writeFile(path.join(cache, "templates-media", sha256.slice(0, 2), sha256), "damaged");
      expect((await fetch(`${base(session)}templates-media/omni/film/000.webp`)).status).toBe(503);
      await session.close();
      await expect(session.selection).rejects.toThrow("closed");
    });
  });

  it("rejects duplicate concurrent selection attempts", async () => {
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 2_000,
    });
    const responses = await Promise.all([
      post(session, "omni"),
      post(session, "omni"),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([204, 409]);
    expect(await session.selection).toBe("omni");
  });

  it("times out and closes the listener", async () => {
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 20,
    });
    await expect(session.selection).rejects.toThrow("timed out");
    await expect(fetch(session.url)).rejects.toThrow();
  });

  it("honors an abort signal and closes the listener", async () => {
    const controller = new AbortController();
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 2_000,
      signal: controller.signal,
    });
    controller.abort();
    await expect(session.selection).rejects.toThrow("cancelled");
    await expect(fetch(session.url)).rejects.toThrow();
  });

  it("requires the session token and rejects foreign origins on POST /select", async () => {
    const session = await startGallery({
      galleryRoot: await galleryRoot(),
      timeoutMs: 2_000,
    });
    const url = new URL(session.url);
    expect(url.searchParams.get("session")).toMatch(/^[A-Za-z0-9_-]{32}$/);
    const select = `${base(session)}select`;
    const body = JSON.stringify({ id: "omni" });

    // No token at all: what any other page or process would send.
    expect((await fetch(select, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    })).status).toBe(403);
    // A "simple" cross-site request that skips the CORS preflight.
    expect((await fetch(select, {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "https://evil.example" },
      body,
    })).status).toBe(403);
    // The right token from the wrong origin.
    expect((await fetch(select, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
        "x-praxis-session": token(session),
      },
      body,
    })).status).toBe(403);
    // A wrong token.
    expect((await fetch(select, {
      method: "POST",
      headers: { "content-type": "application/json", "x-praxis-session": "x".repeat(32) },
      body,
    })).status).toBe(403);
    // A rebinding attempt: right port, wrong Host.
    expect(await statusWithHost(`${base(session)}catalog.json`, "attacker.example")).toBe(421);

    // The browser flow: opening the session URL sets a SameSite=Strict cookie,
    // and the same-origin POST carries it.
    const page = await fetch(session.url);
    const cookie = page.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect((await fetch(base(session))).headers.get("set-cookie")).toBeNull();
    const accepted = await fetch(select, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: url.origin,
        cookie: cookie.split(";")[0],
      },
      body,
    });
    expect(accepted.status).toBe(204);
    expect(await session.selection).toBe("omni");
  });
});

function statusWithHost(url: string, host: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(url, { headers: { host } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    });
    request.once("error", reject);
    request.end();
  });
}

function base(session: { url: string }): string {
  return new URL("/", session.url).href;
}

function token(session: { url: string }): string {
  return new URL(session.url).searchParams.get("session") ?? "";
}

function post(session: { url: string }, id: string): Promise<Response> {
  return fetch(`${base(session)}select`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-praxis-session": token(session) },
    body: JSON.stringify({ id }),
  });
}
