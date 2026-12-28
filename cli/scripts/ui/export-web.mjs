#!/usr/bin/env node
// Publishes the landing-page templates to the Praxis website (../web): the live
// preview pages under public/templates/live/, the gallery screenshots under
// public/templates/previews/, their self-hosted fonts under public/fonts/, and
// lib/ui-templates.json, which the site's Templates section reads. Their media
// already lives in public/templates-media/, the one copy in the repository.
import { access, cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLivePreviews } from "./build-live.mjs";
import { templatesRoot } from "./hero-targets.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export async function exportToWeb(webRoot = path.resolve(cliRoot, "../web")) {
  try {
    await access(path.join(webRoot, "package.json"));
  } catch {
    return undefined;
  }
  const publicRoot = path.join(webRoot, "public");
  const ids = await buildLivePreviews({ base: "/templates/live/", outDir: path.join(publicRoot, "templates", "live") });

  const previews = path.join(publicRoot, "templates", "previews");
  await rm(previews, { recursive: true, force: true });
  await cp(path.join(templatesRoot, "ui.catalog", "gallery", "previews"), previews, { recursive: true });

  // The templates' fonts, under public/fonts/ where their CSS looks for them: only the families the previews use.
  const fonts = path.join(publicRoot, "fonts");
  await rm(fonts, { recursive: true, force: true });
  const families = new Set();
  for (const id of ids) {
    const manifest = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "manifest.json"), "utf8"));
    for (const { source } of manifest.overlays) if (source.startsWith("../ui.catalog/fonts/")) families.add(path.basename(source));
  }
  for (const family of families) await cp(path.join(templatesRoot, "ui.catalog", "fonts", family), path.join(fonts, family), { recursive: true });

  const catalog = JSON.parse(await readFile(path.join(templatesRoot, "ui.catalog", "catalog.json"), "utf8"));
  const data = catalog.map(({ id, label, description, traits, theme, previews: shots }) => ({
    id,
    label,
    description,
    traits,
    theme,
    thumbnail: `/templates/${shots.thumbnail.path}`,
    desktop: `/templates/${shots.desktop.path}`,
    mobile: `/templates/${shots.mobile.path}`,
    live: `/templates/live/${id}/index.html`,
  }));
  await writeFile(path.join(webRoot, "lib", "ui-templates.json"), `${JSON.stringify(data, null, 2)}\n`);
  return { templates: ids.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await exportToWeb();
  if (!result) console.log("No ../web project found; nothing exported.");
  else console.log(`Website updated: ${result.templates} templates.`);
}
