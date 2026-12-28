#!/usr/bin/env node
// Writes a landing-page template's JavaScript files from its TypeScript ones,
// deterministically (and the kit every core imports, with --kit or --all):
//
//   files/core-ts/   → files/core-js/    .ts → .js
//   files/next-ts/   → files/next-js/    .tsx → .jsx, .ts → .js
//   files/vite-ts/   → files/vite-js/
//   files/vue-ts/    → files/vue-js/     <script lang="ts"> blocks → plain <script>
//   files/astro-ts/  → files/astro-js/   the frontmatter and every <script> block
//
// Only the type syntax goes: the TypeScript compiler's transpiler (no type
// check, ESNext, JSX preserved, comments kept). Other files are copied, except
// theme.css, which build-design.mjs writes. The output is committed; --check
// fails when it differs from what is committed (cli/tests/ui/heroCore.test.ts
// runs the same check for every template).
//
//   node scripts/ui/transpile-hero.mjs omni
//   node scripts/ui/transpile-hero.mjs omni --check
//   node scripts/ui/transpile-hero.mjs --all --check
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { HERO_TARGETS, KIT, KIT_ROOT, namedTemplates, templatesRoot } from "./hero-targets.mjs";

/** Files a JavaScript target never takes from its TypeScript twin. */
const OWNED_ELSEWHERE = new Set(["theme.css"]);

/**
 * TypeScript to JavaScript, types removed and nothing else. `keepImports`
 * keeps every import that is not `import type` (for Vue and Astro, whose
 * templates use imports the script alone does not).
 */
export function transpile(source, fileName, { keepImports = false } = {}) {
  const output = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      removeComments: false,
      verbatimModuleSyntax: keepImports,
      useDefineForClassFields: true,
    },
    reportDiagnostics: false,
  }).outputText;
  return output.replace(/\n\/\/# sourceMappingURL=.*$/, "");
}

/** A Vue single-file component with every <script lang="ts"> block made plain. */
export function transpileVue(source, fileName) {
  return source.replace(/<script(\s[^>]*?)?\s+lang="ts"([^>]*)>([\s\S]*?)<\/script>/g, (_, before = "", after = "", body) =>
    `<script${before}${after}>\n${transpile(body, `${fileName}.ts`, { keepImports: true }).trim()}\n</script>`);
}

/** An Astro component with its frontmatter and its <script> blocks made plain. */
export function transpileAstro(source, fileName) {
  let output = source.replace(/^---\n([\s\S]*?)\n---\n/, (_, body) =>
    `---\n${transpile(body, `${fileName}.ts`, { keepImports: true }).trim()}\n---\n`);
  output = output.replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g, (whole, attributes = "", body) => {
    if (/is:inline|type="application\/(ld\+)?json"/.test(attributes)) return whole;
    const indent = body.match(/\n([ \t]*)\S/)?.[1] ?? "";
    const plain = transpile(body, `${fileName}.ts`, { keepImports: true }).trim();
    return `<script${attributes}>\n${plain.split("\n").map((line) => (line ? indent + line : line)).join("\n")}\n</script>`;
  });
  return output;
}

/** The JavaScript twin of one file: [its path, its contents]. */
export function javascriptFile(relative, source) {
  const extension = path.extname(relative);
  if (extension === ".tsx") return [relative.slice(0, -4) + ".jsx", transpile(source, relative)];
  if (extension === ".ts" && !relative.endsWith(".d.ts")) return [relative.slice(0, -3) + ".js", transpile(source, relative)];
  if (extension === ".vue") return [relative, transpileVue(source, relative)];
  if (extension === ".astro") return [relative, transpileAstro(source, relative)];
  return [relative, source];
}

async function walk(root, relative = "") {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const child = path.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await walk(root, child));
    else files.push(child);
  }
  return files.sort();
}

/** The pairs [TypeScript folder, JavaScript folder] a template has, relative to its files/. */
export function pairsOf(heroRoot) {
  const pairs = [["core-ts", "core-js"]];
  for (const target of HERO_TARGETS) {
    if (target.from && existsSync(path.join(heroRoot, "files", target.from))) pairs.push([target.from, target.dir]);
  }
  return pairs;
}

/** Every JavaScript file a template should have, as { path relative to its folder: contents }. */
export async function expectedJavaScript(heroRoot) {
  const outputs = {};
  for (const [from, to] of pairsOf(heroRoot)) {
    const source = path.join(heroRoot, "files", from);
    for (const relative of await walk(source)) {
      if (OWNED_ELSEWHERE.has(path.basename(relative))) continue;
      if (relative.endsWith(".d.ts")) continue;
      const [target, contents] = javascriptFile(relative, await readFile(path.join(source, relative), "utf8"));
      outputs[path.join("files", to, target)] = contents;
    }
  }
  return outputs;
}

/** Differences between the committed JavaScript and a fresh transpile, as messages. */
export async function checkHero(heroRoot) {
  const problems = [];
  const expected = await expectedJavaScript(heroRoot);
  const name = path.basename(heroRoot);
  for (const [relative, contents] of Object.entries(expected)) {
    let actual;
    try { actual = await readFile(path.join(heroRoot, relative), "utf8"); } catch { actual = undefined; }
    if (actual !== contents) problems.push(`${name}/${relative} is ${actual === undefined ? "missing" : "stale"} (run node scripts/ui/transpile-hero.mjs ${name.slice(3)})`);
  }
  for (const [, to] of pairsOf(heroRoot)) {
    const dir = path.join(heroRoot, "files", to);
    if (!existsSync(dir)) continue;
    for (const relative of await walk(dir)) {
      const key = path.join("files", to, relative);
      if (!(key in expected) && !OWNED_ELSEWHERE.has(path.basename(relative))) {
        problems.push(`${name}/${key} has no TypeScript source; delete it or add its source`);
      }
    }
  }
  return problems;
}

/** Writes a template's JavaScript files and removes ones without a TypeScript source. */
export async function writeHero(heroRoot) {
  const expected = await expectedJavaScript(heroRoot);
  for (const [, to] of pairsOf(heroRoot)) {
    const dir = path.join(heroRoot, "files", to);
    if (!existsSync(dir)) continue;
    for (const relative of await walk(dir)) {
      if (!(path.join("files", to, relative) in expected) && !OWNED_ELSEWHERE.has(path.basename(relative))) {
        await rm(path.join(dir, relative));
      }
    }
  }
  for (const [relative, contents] of Object.entries(expected)) {
    const file = path.join(heroRoot, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  return Object.keys(expected).length;
}

/** The kit's JavaScript: written, or (check) compared. */
export async function transpileKit({ check = false } = {}) {
  const [, contents] = javascriptFile(`${KIT}.ts`, await readFile(path.join(KIT_ROOT, "ts", `${KIT}.ts`), "utf8"));
  const file = path.join(KIT_ROOT, "js", `${KIT}.js`);
  if (check) return await readFile(file, "utf8").catch(() => "") === contents ? [] : [`ui.catalog/kit/js/${KIT}.js is stale (run node scripts/ui/transpile-hero.mjs --kit)`];
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
  return [];
}

async function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const all = args.includes("--all");
  const ids = args.filter((arg) => !arg.startsWith("--"));
  if (ids.length === 0 && !all && !args.includes("--kit")) {
    console.error("Usage: node scripts/ui/transpile-hero.mjs (<template>... | --kit | --all) [--check]");
    process.exit(2);
  }
  const problems = all || args.includes("--kit") ? await transpileKit({ check }) : [];
  for (const id of all ? namedTemplates([]) : ids.length ? namedTemplates(ids) : []) {
    const root = path.join(templatesRoot, `ui.${id}`);
    if (check) problems.push(...await checkHero(root));
    else console.log(`${id}: ${await writeHero(root)} JavaScript files written.`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  } else if (check) {
    console.log("The committed JavaScript matches the TypeScript.");
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
