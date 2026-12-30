import path from "node:path";
import { z } from "zod";
import { FRONTEND_FRAMEWORKS_V4 } from "../../../config/v4";
import { environmentNames, FRONTENDS, packageRanges } from "../../node";
import type { Manifest } from "../../repository";
import { withoutComments } from "../../routes";
import { inside } from "./project";

/*
 * What adopt knows about a frontend: its framework, how it is built, and, by
 * reading its code, its pages and the requests it makes. Its code is never
 * changed in an adoption; the lists are for the person, and a check.
 */

export type Framework = (typeof FRONTEND_FRAMEWORKS_V4)[number];

/** Kept in praxis.adoption.json, where it can be corrected. */
export const frontendFacts = {
  /** Its folder when the adoption started; "" when it shares the root with the backend. */
  folder: z.string(),
  framework: z.enum(FRONTEND_FRAMEWORKS_V4),
  /** The command that builds it alone, run in its folder; null when it cannot be built here. */
  build: z.string().min(1).nullable(),
  /** Where that writes, from its folder. */
  output: z.string().min(1),
  pages: z.array(z.string()),
  requests: z.array(z.string()),
};
export interface FrontendDetected {
  folder: string;
  framework: Framework;
  version: string;
  language: "typescript" | "javascript";
  build: string | null;
  output: string;
  /** Names of the variables its code reads while it is built. Never their values. */
  environment: string[];
  pages: string[];
  /** "GET /api/orders": requests written in its code. */
  requests: string[];
}

/** Frontends Praxis has no template for, by package. Those that use React or Vue inside come before them. */
const OTHERS: Readonly<Record<string, string>> = {
  nuxt: "Nuxt", "@remix-run/react": "Remix", gatsby: "Gatsby", "react-scripts": "Create React App", svelte: "Svelte", "solid-js": "Solid", preact: "Preact",
};
const OURS: ReadonlyArray<[string, Framework]> = [["next", "next"], ["astro", "astro"], ["@angular/core", "angular"], ["vue", "vue"]];

/** The framework in Praxis's words, or the name of one it does not have. */
export function frameworkOf(manifest: Manifest): { framework: Framework; version: string } | { other: string } {
  const ranges = packageRanges(manifest);
  const other = Object.keys(OTHERS).find((name) => name in ranges);
  if (other) return { other: OTHERS[other] };
  const own = OURS.find(([name]) => name in ranges);
  if (own) return { framework: own[1], version: ranges[own[0]] };
  if ("react-dom" in ranges && "vite" in ranges) return { framework: "vite", version: ranges["react-dom"] };
  if ("vite" in ranges) return { other: "Vite without React" };
  return { other: `${FRONTENDS[Object.keys(FRONTENDS).find((name) => name in ranges) ?? ""] ?? "React"} without Vite or Next.js` };
}

const COMMANDS: Readonly<Record<Framework, RegExp>> = { next: /^next build\b/, vite: /^vite build\b/, vue: /^vite build\b/, astro: /^astro build\b/, angular: /^ng build\b/ };
const SCRIPT = /\.(?:[cm]?[jt]sx?|vue|astro)$/;
const isTest = (file: string) => /(?:^|\/)(?:tests?|__tests__|e2e|cypress|playwright)\/|\.(?:test|spec|stories)\./.test(file);
const isSetting = (file: string) => /(?:^|\/)[^/]*\.config\.[cm]?[jt]s$/.test(file);

/** The part of a combined build that is the frontend's: "vite build" of "tsc && vite build". */
function ownCommand(scripts: Readonly<Record<string, string>>, framework: Framework): string | null {
  const parts = Object.values(scripts).flatMap((script) => script.split(/&&|;/).map((part) => part.trim()));
  return parts.find((part) => COMMANDS[framework].test(part)) ?? null;
}

function outputOf(files: ReadonlyMap<string, string>, framework: Framework, pagesRoot: string): string {
  const settings = [...files].filter(([file]) => isSetting(file) && !file.includes("/")).map(([, text]) => withoutComments(text)).join("\n");
  if (framework === "next") return /output\s*:\s*["']export["']/.test(settings) ? "out" : /distDir\s*:\s*["']([^"']+)["']/.exec(settings)?.[1] ?? ".next";
  // outDir: "x", and outDir: path.resolve(__dirname, "x"). Vite takes a relative one from its root.
  const written = /outDir\s*:\s*(path\s*\.\s*\w+\([^"')]*(?:\([^)]*\)[^"')]*)?)?["']([^"']+)["']/.exec(settings);
  const root = /(?:^|[\s,{])root\s*:\s*[^,\n]*["']([^"']+)["']/.exec(settings)?.[1] ?? (pagesRoot && /\broot\b/.test(settings) ? pagesRoot : "");
  if (written) return path.posix.join(written[1] ? "" : root, written[2]).replace(/\/$/, "");
  return path.posix.join(root, "dist");
}

export interface FrontendSource {
  /** Its files, with paths from its folder. */
  files: ReadonlyMap<string, string>;
  /** Its files that are not read too. */
  names: Iterable<string>;
  manifest: Manifest;
  packageManager: string;
  folder: string;
  /** It shares its package.json with the backend. */
  shared: boolean;
  /** The folder of index.html, for one that shares the root. */
  root?: string;
}

export function readFrontend({ files, names, manifest, packageManager, folder, shared, root = "" }: FrontendSource, framework: Framework, version: string): FrontendDetected {
  const scripts = (manifest.scripts ?? {}) as Record<string, string>;
  const code = [...files].filter(([file]) => SCRIPT.test(file) && !isTest(file));
  const variables = new Set(shared ? [] : environmentNames(code, files));
  for (const [file, text] of code) {
    const source = withoutComments(text);
    for (const match of source.matchAll(/import\.meta\.env\.([A-Za-z_]\w*)/g)) variables.add(match[1]);
    if (isSetting(file)) for (const match of source.matchAll(/\benv(?:\.|\[["'])([A-Z][A-Z0-9_]*)\b/g)) variables.add(match[1]);
  }
  for (const name of ["MODE", "DEV", "PROD", "SSR", "BASE_URL", "NODE_ENV", "CI", "NETLIFY", "VERCEL"]) variables.delete(name);
  return {
    folder,
    framework,
    version,
    language: framework === "angular" || [...names].some((file) => /\.tsx?$/.test(file) && !/\.(?:d|config)\.ts$/.test(file)) ? "typescript" : "javascript",
    build: shared ? ownCommand(scripts, framework) : scripts.build ? `${packageManager} run build` : null,
    output: outputOf(files, framework, root),
    environment: [...variables].sort(),
    pages: pagesOf(files, framework, root),
    requests: requestsOf(code),
  };
}

/** Variables a bundler puts in what a browser downloads, by the start of their names. */
export const isPublicName = (name: string): boolean => /^(?:VITE|NEXT_PUBLIC|PUBLIC|NG_APP)_/.test(name);

/* ------------------------------------------------------- pages and requests */

/** The addresses of its pages: files where the framework has pages by file, and the paths of a router in the code. */
export function pagesOf(files: ReadonlyMap<string, string>, framework: Framework, root = ""): string[] {
  const pages = new Set<string>();
  const address = (route: string) => `/${route.split("/").filter((part) => part && part !== "index" && !/^\(.*\)$/.test(part)).join("/")}`;
  for (const file of files.keys()) {
    const app = framework === "next" ? /^(?:src\/)?app\/(?:(.*)\/)?(page|route)\.(?:tsx?|jsx?|mdx?)$/.exec(file) : undefined;
    if (app) pages.add(address(app[1] ?? ""));
    const page = framework === "next" || framework === "astro" ? /^(?:src\/)?pages\/(.+)\.(?:tsx?|jsx?|astro|mdx?|html)$/.exec(file) : undefined;
    if (page && !/(?:^|\/)_/.test(page[1])) pages.add(address(page[1]));
  }
  for (const [file, text] of files) {
    if (!SCRIPT.test(file) || isTest(file)) continue;
    const source = withoutComments(text);
    if (/["'](?:react-router|react-router-dom|wouter|vue-router|@tanstack\/react-router|@angular\/router)["']/.test(source)) {
      for (const match of source.matchAll(/<Route\b[^>]*?\spath=\{?["'`]([^"'`]*)["'`]/g)) pages.add(`/${match[1].replace(/^\//, "")}`);
      for (const match of source.matchAll(/(?:^|[\s,{])path\s*:\s*["'`]([^"'`]*)["'`]/g)) pages.add(`/${match[1].replace(/^\//, "")}`);
    }
  }
  // A site whose pages are HTML files, or that has one page.
  for (const file of files.keys()) {
    const html = new RegExp(`^${inside(root).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^/]+)\\.html$`).exec(file);
    if (html && framework !== "next" && framework !== "astro") pages.add(html[1] === "index" ? "/" : `/${html[1]}.html`);
  }
  return [...pages].sort();
}

/** Requests whose address is written in the code: fetch("/api/orders"), api.post(`/orders/${id}`). The lengths have limits, or a script of megabytes takes minutes. */
export function requestsOf(code: ReadonlyArray<[string, string]>): string[] {
  const requests = new Set<string>();
  for (const [file, text] of code) {
    if (isSetting(file)) continue;
    const source = withoutComments(text);
    for (const match of source.matchAll(/(?<![\w$])(fetch|axios|ky|(?:[\w$]{1,40}\.){0,6}[\w$]{0,40}(?:[aA]pi|[cC]lient|[hH]ttp|[rR]equest|[fF]etch)[\w$]{0,40})(?:\.(get|post|put|patch|delete))?\s*(?:<[^>()]*>)?\(\s*(?:["'](\/[^"'\s]*)["']|["'](https?:\/\/[^"'\s]*)["']|`((?:https?:\/\/)?(?:\$\{[^{}]*\})?[^`\s]*)`)/g)) {
      const written = match[3] ?? match[4] ?? match[5];
      const at = written.replace(/^\$\{[^{}]*\}/, "").replace(/\$\{[^{}]*\}/g, ":value").replace(/[?#].*$/, "");
      if (!/^(?:\/|https?:\/\/)/.test(at)) continue;
      const rest = source.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 300);
      const method = match[2] ?? /^\s*,\s*\{[^;]*?\bmethod\s*:\s*["'`](\w+)["'`]/.exec(rest)?.[1] ?? "GET";
      requests.add(`${method.toUpperCase()} ${at}`);
    }
  }
  return [...requests].sort();
}
