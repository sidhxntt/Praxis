// SEO and AI-search (AEO) basics, made from site.json (name, description,
// public pages) and this site's public address in .env: the page tags,
// schema.org JSON-LD, robots.txt, sitemap.xml and llms.txt.
//
// Add each new public page to site.json. Leave private and utility pages out.
// A robots.txt, sitemap.xml or llms.txt of your own in public/ is kept.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

/** The address used when .env sets none: each dev server's own. */
export const LOCAL_URL = {
  vite: "http://localhost:5173",
  astro: "http://localhost:4321",
  angular: "http://localhost:4200",
};

/**
 * The public address without a trailing slash.
 * @param {string | undefined} value the .env setting
 * @param {string} fallback
 */
export function siteUrl(value, fallback) {
  return (value?.trim() || fallback).replace(/\/+$/, "");
}

/** @param {string} value */
function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * schema.org data for the site, safe to put inside a script element.
 * @param {{ name: string, description: string }} site
 * @param {string} url
 */
export function jsonLd(site, url) {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: site.name,
    description: site.description,
    url: `${url}/`,
  }).replace(/</g, "\\u003c");
}

/**
 * robots.txt, sitemap.xml and llms.txt, by file name.
 * @param {{ name: string, description: string, pages: { path: string, title: string }[] }} site
 * @param {string} url
 * @returns {Record<string, string>}
 */
export function siteFiles(site, url) {
  const locations = site.pages.map((page) => `  <url><loc>${escapeHtml(url + page.path)}</loc></url>`);
  const links = site.pages.map((page) => `- [${page.title}](${url}${page.path})`);
  return {
    "robots.txt": `User-agent: *\nAllow: /\n\nSitemap: ${url}/sitemap.xml\n`,
    "sitemap.xml": [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...locations,
      "</urlset>",
      "",
    ].join("\n"),
    "llms.txt": [`# ${site.name}`, "", `> ${site.description}`, "", "## Pages", "", ...links, ""].join("\n"),
  };
}

/**
 * index.html with the tags, the JSON-LD and a summary for readers that run no
 * JavaScript. A description the page already has is kept, and a page with a
 * canonical link is left as it is.
 * @param {string} html
 * @param {{ name: string, description: string }} site
 * @param {string} url
 */
export function withSeo(html, site, url) {
  if (html.includes('rel="canonical"')) return html;
  const name = escapeHtml(site.name);
  const description = escapeHtml(site.description);
  const address = escapeHtml(`${url}/`);
  const tags = [
    ...(/<meta\s+name="description"/.test(html) ? [] : [`<meta name="description" content="${description}" />`]),
    `<link rel="canonical" href="${address}" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${name}" />`,
    `<meta property="og:title" content="${name}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${address}" />`,
    '<meta name="twitter:card" content="summary" />',
    `<meta name="twitter:title" content="${name}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<script type="application/ld+json">${jsonLd(site, url)}</script>`,
  ];
  return html
    .replace(/[ \t]*<\/head>/, () => `${tags.map((tag) => `    ${tag}\n`).join("")}  </head>`)
    .replace(/<body[^>]*>/, (body) => `${body}\n    <noscript><h1>${name}</h1><p>${description}</p></noscript>`);
}

/** The folder this file and site.json are in. */
function projectFolder() {
  return path.dirname(fileURLToPath(import.meta.url));
}

function readSite() {
  return JSON.parse(readFileSync(path.join(projectFolder(), "site.json"), "utf8"));
}

/**
 * The Vite plugin (Vite and Vue): adds the tags to index.html, and serves and
 * builds robots.txt, sitemap.xml and llms.txt.
 * @returns {import("vite").Plugin}
 */
export function seo({ envKey = "VITE_APP_URL", fallback = LOCAL_URL.vite } = {}) {
  let publicDir = "";
  let url = fallback;
  const files = () =>
    Object.entries(siteFiles(readSite(), url)).filter(
      ([name]) => !(publicDir && existsSync(path.join(publicDir, name))),
    );
  return {
    name: "praxis:seo",
    configResolved(config) {
      publicDir = config.publicDir;
      url = siteUrl(config.env[envKey], fallback);
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = files().find(([name]) => request.url === `/${name}`);
        if (!file) return next();
        const type = file[0].endsWith(".xml") ? "application/xml" : "text/plain";
        response.setHeader("Content-Type", `${type}; charset=utf-8`);
        response.end(file[1]);
      });
    },
    transformIndexHtml(html) {
      return withSeo(html, readSite(), url);
    },
    generateBundle() {
      for (const [fileName, source] of files()) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

/**
 * PUBLIC_APP_URL from the environment, else from the .env files (Angular's
 * build reads none itself).
 */
function angularAddress() {
  let value = process.env.PUBLIC_APP_URL?.trim();
  if (!value) {
    for (const name of [".env", ".env.local", ".env.production", ".env.production.local"]) {
      const file = path.join(projectFolder(), name);
      if (existsSync(file)) value = parseEnv(readFileSync(file, "utf8")).PUBLIC_APP_URL?.trim() || value;
    }
  }
  if (value && !/^https?:\/\//.test(value)) {
    throw new Error(`PUBLIC_APP_URL must be an http(s) URL, not "${value}"`);
  }
  return siteUrl(value, LOCAL_URL.angular);
}

// `node seo.mjs <build output>` runs after `ng build` (the build script).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const output = process.argv[2];
  if (!output) throw new Error("Usage: node seo.mjs <build output folder>");
  const site = readSite();
  const url = angularAddress();
  const index = path.join(output, "index.html");
  writeFileSync(index, withSeo(readFileSync(index, "utf8"), site, url));
  for (const [name, contents] of Object.entries(siteFiles(site, url))) {
    const file = path.join(output, name);
    if (!existsSync(file)) writeFileSync(file, contents);
  }
}
