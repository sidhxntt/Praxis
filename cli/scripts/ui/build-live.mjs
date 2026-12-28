#!/usr/bin/env node
// Builds the live previews: one small page per landing-page template that
// renders it exactly as a generated project ships it (the vite-ts component,
// unchanged), with React shared between them in assets/. The CLI's gallery
// server serves templates/ui.catalog/gallery/live/ in its preview dialog, with
// the media under /templates-media/ and the fonts under /fonts/; the website
// has its own copy (export-web.mjs).
//
//   node scripts/ui/build-live.mjs                    the gallery's previews
//   node scripts/ui/build-live.mjs omni --out DIR     one template, somewhere else
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { heroCoreResolver, namedTemplates, templatesRoot } from "./hero-targets.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const galleryLive = path.join(templatesRoot, "ui.catalog", "gallery", "live");

/** ids: the templates (default: all); base: the URL the pages are served under; outDir: where they are written. */
export async function buildLivePreviews({ ids = [], base = "/live/", outDir = galleryLive } = {}) {
  const workRoot = path.join(cliRoot, "node_modules", ".cache", `praxis-ui-live-${process.pid}-${base.replace(/\W+/g, "-")}`);
  const names = namedTemplates(ids);
  const input = {};
  try {
    for (const id of names) {
      const template = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "template.json"), "utf8"));
      const component = path.join(templatesRoot, `ui.${id}`, "files", "vite-ts", "src", "components", `${template.component}.tsx`);
      const dir = path.join(workRoot, id);
      await mkdir(dir, { recursive: true });
      await writeFile(path.join(dir, "index.html"), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${template.name} · live preview</title>
<link rel="icon" href="data:,">
<style>html,body{margin:0}</style>
</head>
<body>
<div id="root"></div>
<script type="module" src="./main.tsx"></script>
</body>
</html>
`);
      await writeFile(path.join(dir, "main.tsx"), `import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import Page from ${JSON.stringify(component)};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
`);
      input[id] = path.join(dir, "index.html");
    }
    await build({
      root: workRoot,
      base,
      configFile: false,
      logLevel: "error",
      publicDir: false,
      plugins: [heroCoreResolver()],
      resolve: { dedupe: ["react", "react-dom"] },
      oxc: { jsx: { runtime: "automatic" } },
      build: {
        outDir,
        emptyOutDir: true,
        modulePreload: { polyfill: false },
        rollupOptions: { input },
      },
    });
  } finally {
    await rm(workRoot, { recursive: true, force: true });
  }
  return names;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const out = args.includes("--out") ? path.resolve(args[args.indexOf("--out") + 1]) : undefined;
  const ids = args.filter((argument, index) => !argument.startsWith("--") && args[index - 1] !== "--out");
  if (ids.length && !out) {
    console.error("The gallery holds every template; to build some of them, pass --out DIR.");
    process.exit(2);
  }
  const built = await buildLivePreviews({ ids, ...(out ? { outDir: out } : {}) });
  console.log(`Built ${built.length} live preview${built.length === 1 ? "" : "s"}.`);
}
