#!/usr/bin/env node
// Opens one landing-page template in the CLI's own gallery, exactly as a person
// choosing a template sees it, without touching the shared gallery files:
//
//   node scripts/ui/preview.mjs omni
//
// It builds the live preview and the screenshots into a temporary folder,
// serves them with the CLI's gallery server and the media from
// web/public/templates-media/, prints the address, and stops on Ctrl+C.
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLivePreviews } from "./build-live.mjs";
import { namedTemplates, templatesRoot } from "./hero-targets.mjs";
import { mediaRoot } from "./media.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const [id] = process.argv.slice(2);
if (!id) {
  console.error("Usage: node scripts/ui/preview.mjs <template>");
  process.exit(2);
}
namedTemplates([id]);
const root = await mkdtemp(path.join(os.tmpdir(), `praxis-preview-${id}-`));
const galleryRoot = path.join(root, "gallery");
const gallery = path.join(templatesRoot, "ui.catalog", "gallery");
await cp(path.join(gallery, "index.html"), path.join(galleryRoot, "index.html"));
await cp(path.join(gallery, "_next"), path.join(galleryRoot, "_next"), { recursive: true });
execFileSync(process.execPath, [path.join(cliRoot, "scripts/ui/render-previews.mjs"), id, "--output", root], { stdio: "inherit" });
await buildLivePreviews({ ids: [id], outDir: path.join(galleryRoot, "live") });

process.env.PRAXIS_MEDIA_BASE ??= mediaRoot;
const require = createRequire(import.meta.url);
require("ts-node/register/transpile-only");
const { startGallery } = require(path.join(cliRoot, "src/ui/gallery.ts"));
const session = await startGallery({ galleryRoot, templatesRoot, timeoutMs: 8 * 60 * 60_000 });
console.log(`${session.url}\nThe page alone: ${new URL(`/live/${id}/`, session.url)}`);
const done = async () => {
  await rm(root, { recursive: true, force: true });
  process.exit(0);
};
process.on("SIGINT", done);
process.on("SIGTERM", done);
await session.selection.then((picked) => console.log(`Selected ${picked}.`), () => undefined);
await done();
