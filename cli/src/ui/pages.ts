import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * The pages Praxis opens on 127.0.0.1: the template gallery (index.html) and
 * praxiflow view (view.html). cli/gallery-app builds both ahead of a release
 * into templates/ui.catalog/gallery, so nothing is built on the person's
 * machine; the two servers read them from there with this.
 */

const ASSET_TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export const pagesRoot = (templatesRoot: string): string => path.join(templatesRoot, "ui.catalog", "gallery");

export const isPageAsset = (pathname: string): boolean => pathname.startsWith("/_next/");

/** A script, style or font of the built pages, or null. Only /_next/static is ever read. */
export async function readPageAsset(root: string, pathname: string): Promise<{ type: string; bytes: Buffer } | null> {
  if (!/^\/_next\/static\/[a-zA-Z0-9._/-]+$/.test(pathname)) return null;
  const type = ASSET_TYPES[path.extname(pathname)];
  const file = path.resolve(root, `.${pathname}`);
  if (!type || !file.startsWith(`${path.resolve(root, "_next/static")}${path.sep}`)) return null;
  try {
    return { type, bytes: await readFile(file) };
  } catch {
    return null;
  }
}

/** The scripts written into a page, by hash: the policy then runs these and no other inline script. */
export function inlineScripts(html: string): string {
  return [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`)
    .join(" ");
}
