#!/usr/bin/env node
// Starts the port of a finished page (plain index.html and <id>.js) as
// templates/ui.<id>/files/core-ts/<id>-core.ts:
//
//   node scripts/ui/scaffold.mjs <id> --from <folder of the finished page> [--force]
//
// The CSS arrives scoped (one nested block under [data-template="<id>"],
// keyframes and @property names prefixed, fonts from the shared store), the
// markup as the body of render(), and the page's script inside run(), with the
// obvious calls already on the stage. What is left is listed in
// docs/hero-porting.md; the script marks what it could not decide with TODO.
// It refuses to overwrite a core unless you pass --force.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fontFaceRules, loadFontRegistry } from "./design.mjs";
import { coreFile, templatesRoot } from "./hero-targets.mjs";

/** Classes every finished page puts on <html> or <body>; they move to the root element. */
const PAGE_STATES = ["fx", "pin", "past", "js"];

/** Those, and the ones this page's scripts name in root.classList and document.body.classList. */
export function pageStates(source) {
  const calls = source.matchAll(/(?:\broot|document\.body|documentElement)\.classList\.\w+\(([^)]*)/g);
  return [...new Set([...PAGE_STATES, ...[...calls].flatMap(([, list]) => [...list.matchAll(/"([\w-]+)"/g)].map((match) => match[1]))])];
}

/** [{ head, body }] of a stylesheet's (or block's) rules, and declarations as { declaration }. Comments stay with what follows. */
function parse(css) {
  const items = [];
  let start = 0;
  let depth = 0;
  let open = 0;
  for (let index = 0; index < css.length; index += 1) {
    if (css.startsWith("/*", index)) {
      index = css.indexOf("*/", index) + 1;
      continue;
    }
    if (css[index] === '"') index = css.indexOf('"', index + 1);
    else if (css[index] === "{") {
      if (depth === 0) open = index;
      depth += 1;
    } else if (css[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        items.push({ head: css.slice(start, open), body: css.slice(open + 1, index) });
        start = index + 1;
      }
    } else if (css[index] === ";" && depth === 0) {
      items.push({ declaration: css.slice(start, index + 1) });
      start = index + 1;
    }
  }
  return items;
}

function splitSelectors(list) {
  const parts = [];
  let depth = 0;
  let part = "";
  for (const character of list) {
    if (character === "(") depth += 1;
    if (character === ")") depth -= 1;
    if (character === "," && depth === 0) {
      parts.push(part.trim());
      part = "";
    } else part += character;
  }
  return [...parts, part.trim()];
}

/** One selector of the page as a selector nested under the template's root. */
export function scopeSelector(selector, states = PAGE_STATES) {
  const state = `(?:${states.join("|")})`;
  let scoped = selector.replace(/^(?::root|html|body)(?![\w-])/, "&");
  if (new RegExp(`^\\.${state}(?![\\w-])`).test(scoped)) scoped = `&${scoped}`;
  // ".fx body" and "html.fx body.past .x": the page's elements are one root now.
  scoped = scoped.replace(/^(&\S*)\s+(?:html|body)(?![\w-])/, "$1");
  // ".fx .past .a": two states of the same root. A page element may share a state's name, so only right after the root.
  return scoped.replace(new RegExp(`^(&\\S*)\\s+(\\.${state}(?![\\w-]))`), "$1$2");
}

/** The page's stylesheet as { css: rules for inside the root block, globals: keyframes and properties }. */
export function scopeCss(id, css, states = PAGE_STATES) {
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]);
  const properties = [...css.matchAll(/@property\s+--([\w-]+)/g)].map((match) => match[1]);
  const globals = [];
  const rename = (text) => {
    let renamed = text.replace(/(animation(?:-name)?\s*:)([^;}]*)/g, (_, property, value) =>
      property + value.replace(/[\w-]+/g, (word) => (names.includes(word) ? `${id}-${word}` : word)));
    for (const name of properties) renamed = renamed.replace(new RegExp(`--${name}(?![\\w-])`, "g"), `--${id}-${name}`);
    return renamed;
  };
  const scope = (source) => parse(source).map(({ head, body, declaration }) => {
    if (declaration !== undefined) return declaration;
    const lead = head.match(/^\s*(?:\/\*[\s\S]*?\*\/\s*)*/)[0];
    const selector = head.slice(lead.length).trim();
    if (selector.startsWith("@font-face")) return "";
    if (selector.startsWith("@keyframes")) {
      globals.push(`@keyframes ${id}-${selector.split(/\s+/)[1]} {${body}}`);
      return lead.trimEnd();
    }
    if (selector.startsWith("@property")) {
      globals.push(`@property --${id}-${selector.split("--")[1]} {${body}}`);
      return lead.trimEnd();
    }
    if (selector.startsWith("@")) return `${lead}${selector} {${scope(body)}\n  }`;
    // The page's scrolling belongs to the site; the core scrolls by itself.
    const rules = /^(html|\.fx)/.test(selector) ? body.replace(/\s*scroll-behavior:[^;]+;/g, "") : body;
    if (!rules.trim()) return "";
    return `${lead}${splitSelectors(selector).map((item) => scopeSelector(item, states)).join(", ")} {${rules}}`;
  }).join("");
  return { css: rename(scope(css)), globals: globals.map(rename) };
}

const escapeTemplate = (text) => text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** The page's script with the calls that must end with the component on the stage. */
function portScript(script) {
  return script
    .replace(/^\s*\(\(\) => \{\n?/, "").replace(/\}\)\(\);\s*$/, "")
    .replace(/(?<![\w.])addEventListener\(/g, "stage.on(window, ")
    .replace(/\b([\w$.]+(?:\([^()]*\))?)\.addEventListener\(/g, "stage.on($1, ")
    .replace(/(?<![\w.])(?:window\.)?requestAnimationFrame\(/g, "stage.frame(")
    .replace(/(?<![\w.])(?:window\.)?cancelAnimationFrame\(/g, "stage.cancelFrame(")
    .replace(/(?<![\w.])(?:window\.)?setTimeout\(/g, "stage.later(")
    .replace(/document\.(?:documentElement|body)\.classList/g, "root.classList")
    .replace(/document\.getElementById\(([^)]+)\)/g, "root.querySelector<HTMLElement>(`#${$1}`)")
    .replace(/"assets\//g, 'media + "/').replace(/`assets\//g, "`${media}/");
}

export async function scaffoldCore(id, folder) {
  const html = await readFile(path.join(folder, "index.html"), "utf8");
  const script = await readFile(path.join(folder, `${id}.js`), "utf8").catch(() =>
    [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)?.[1] ?? "");
  const registry = await loadFontRegistry();
  const fonts = Object.entries(registry).filter(([, entry]) => entry.templates.includes(id)).map(([family]) => ({ family }));
  const { css, globals } = scopeCss(id, html.match(/<style>([\s\S]*?)<\/style>/)[1], pageStates(html + script));
  const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>\s*/g, "").trim();
  return `/**
 * ${id.toUpperCase()} · landing page. TODO: what it shows, in two sentences.
 *
 * render() is its whole markup as HTML (pure; it runs on the server), mount()
 * starts the film and the events on it, and the wrappers beside this file do
 * nothing else.
 */
import { EARLY_MOTION, escapeHtml, openStage, resetCss, type Stage } from "./template-kit";

export type Props = {
  /** The brand name, wherever it is live text. */
  brand?: string;
  /** The label of the main button. */
  cta?: string;
  /** Where the main button leads. */
  href?: string;
  /** Folder of the film and pictures (the files in media.lock.json). */
  media?: string;
  /** Called when the main button is pressed, before the link is followed. */
  onAction?: () => void;
};

export type Mounted = { update(props: Props): void; destroy(): void };

export const DEFAULTS = {
  brand: "TODO",
  cta: "TODO",
  href: "#contact",
  media: "/templates-media/${id}",
};

const CSS = \`
${fontFaceRules(fonts, registry).join("\n")}
${escapeTemplate(globals.join("\n"))}
[data-template="${id}"] {${escapeTemplate(css.trimEnd())}
}
\`;

type Values = typeof DEFAULTS;

function values(props: Props): Values {
  const given = Object.fromEntries(Object.entries(props).filter(([name, value]) => name in DEFAULTS && value !== undefined));
  return { ...DEFAULTS, ...given };
}

export function render(props: Props = {}): string {
  const value = values(props);
  const media = escapeHtml(value.media);
  return \`<div data-template="${id}">\${EARLY_MOTION}<style>\${resetCss("${id}")}\${CSS}</style>
${escapeTemplate(body).replace(/(["\s,(])assets\//g, "$1\\${media}/").replace(/\\\$\{media\}/g, "${media}")}
</div>\`;
}

export function mount(host: HTMLElement, props: Props = {}): Mounted {
  let current = props;
  const stage = openStage(host, "${id}", () => render(props));
  const apply = () => {
    // TODO: stage.setText for each data-slot, and the main button's href.
  };
  apply();
  if (stage.alive) run(stage, values(props).media, () => current.onAction?.());
  return {
    update(next) {
      current = next;
      apply();
    },
    destroy: stage.destroy,
  };
}

function run(stage: Stage, media: string, onAction: () => void): void {
  const { root, fx, $, $$ } = stage;
${portScript(script)}
}
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const id = args.find((argument) => !argument.startsWith("--"));
  const from = args[args.indexOf("--from") + 1];
  if (!id || !args.includes("--from") || !from) {
    console.error("Usage: node scripts/ui/scaffold.mjs <id> --from <folder of the finished page> [--force]");
    process.exit(2);
  }
  const file = path.join(templatesRoot, `ui.${id}`, "files", "core-ts", coreFile(id));
  if (existsSync(file) && !args.includes("--force")) {
    console.error(`${file} exists; pass --force to replace it`);
    process.exit(1);
  }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, await scaffoldCore(id, path.resolve(from)));
  console.log(`${file} written. Next: docs/hero-porting.md, "Finish the core".`);
}
