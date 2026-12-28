// The documentation site: web/docs/ and what is generated from it. Needs only
// `npm ci` (no CLI build).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import GithubSlugger from "github-slugger";
import ts from "typescript";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file) => readFile(path.join(root, file), "utf8");
const SITE = "https://praxissflow.netlify.app";

async function files(folder, extension) {
  const found = [];
  for (const entry of await readdir(path.join(root, folder), { withFileTypes: true })) {
    const name = `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...(await files(name, extension)));
    else if (extension.test(entry.name)) found.push(name);
  }
  return found;
}

const sources = await files("web/docs", /\.mdx$/);
const pageName = (file) => file.slice("web/docs/".length, -".mdx".length);
const route = (name) => (name === "index" ? "/docs" : `/docs/${name}`);

/** The pages the meta.json files put in the sidebar. */
async function navigation(folder = "web/docs") {
  const { pages } = JSON.parse(await read(`${folder}/meta.json`));
  const found = [];
  for (const item of pages) {
    if (item.startsWith("---")) continue;
    if (item.startsWith("...")) found.push(...(await navigation(`${folder}/${item.slice(3)}`)));
    else found.push(`${folder}/${item}`.slice("web/docs/".length));
  }
  return found;
}

test("every page is in the navigation, and the navigation has only pages", async () => {
  const listed = await navigation();
  const pages = sources.map(pageName);
  assert.deepEqual(pages.filter((page) => !listed.includes(page)), [], "pages missing from a meta.json");
  assert.deepEqual(listed.filter((page) => !pages.includes(page)), [], "meta.json entries without a page");
  assert.deepEqual(listed.filter((page, index) => listed.indexOf(page) !== index), [], "pages listed twice");
});

// The pages as Markdown, llms.txt and the MCP server's index.
execFileSync(process.execPath, [path.join(root, "web/scripts/docs-content.mjs")], {
  stdio: "pipe",
  env: { ...process.env, NEXT_PUBLIC_SITE_URL: "" },
});

const withoutCode = (markdown) => markdown.replace(/^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1[`~]*[ \t]*$/gm, "").replace(/(`+)[\s\S]*?\1/g, "");

async function anchors(name) {
  const markdown = (await read(`web/public/docs/${name}.md`)).replace(/^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1[`~]*[ \t]*$/gm, "");
  const slugger = new GithubSlugger();
  return new Set(
    [...markdown.matchAll(/^[ \t]*(?:(?:\d+\.|-) +)?#{2,6} +(.+)$/gm)].map(([, heading]) =>
      slugger.slug(heading.replace(/\[([^\]]*)]\([^)]*\)/g, "$1").replace(/[`*\\]/g, "")),
    ),
  );
}

test("no internal link points nowhere", async () => {
  const pages = new Map(sources.map((file) => [route(pageName(file)), pageName(file)]));
  const website = [...(await files("web/components", /\.tsx?$/)), ...(await files("web/lib", /\.ts$/)), ...(await files("web/app", /\.tsx?$/))];
  const broken = [];
  for (const file of [...sources, ...website]) {
    const own = sources.includes(file) ? route(pageName(file)) : undefined;
    const text = own ? withoutCode(await read(file)) : await read(file);
    const links = own
      ? [...text.matchAll(/\]\(([^)\s]+)[^)]*\)|\bhref="([^"]+)"/g)].map((match) => match[1] ?? match[2])
      : [...text.matchAll(/["'`](\/docs(?:[/#][^"'`\s${}]*)?)["'`]/g)].map((match) => match[1]);
    for (const link of links) {
      if (/^(?:mailto:|https?:)/i.test(link) && !link.startsWith(`${SITE}/docs`)) continue;
      const url = new URL(link, `${SITE}${own ?? "/"}`);
      const target = url.pathname.replace(/\/$/, "");
      if (target !== "/docs" && !target.startsWith("/docs/")) continue;
      const name = pages.get(target.replace(/\.md$/, "")) ?? (target === "/docs/index.md" ? "index" : undefined);
      if (!name || (url.hash && !(await anchors(name)).has(decodeURIComponent(url.hash.slice(1))))) broken.push(`${file}: ${link}`);
    }
  }
  assert.deepEqual(broken, []);
});

// Only the open tab is in the page, so a heading in another one is a dead entry
// in the table of contents.
test("no heading sits inside tabs", async () => {
  const hidden = [];
  for (const file of sources) {
    for (const [tabs] of (await read(file)).matchAll(/^<Tabs[\s\S]*?^<\/Tabs>/gm)) {
      for (const [heading] of withoutCode(tabs).matchAll(/^[ \t]*#{2,6} .+$/gm)) hidden.push(`${file}: ${heading.trim()}`);
    }
  }
  assert.deepEqual(hidden, []);
});

/** The names in a `const NAME = [...]` of a committed source file. */
async function list(file, name) {
  const source = await read(file);
  const body = source.match(new RegExp(`\\b${name} = \\[([\\s\\S]*?)\\]`))?.[1];
  assert.ok(body, `${file}: ${name} not found`);
  const names = [];
  for (const [, spread, word] of body.matchAll(/\.\.\.(\w+)|"([^"]+)"/g)) {
    names.push(...(spread ? await list(file, spread) : [word]));
  }
  return names;
}

test("the CLI reference has every command and every answer flag", async () => {
  const reference = await read("web/docs/reference/cli.mdx");
  const commands = await list("cli/src/cli/command.ts", "COMMAND_NAMES");
  const generators = await list("cli/src/generators/types.ts", "GENERATOR_KINDS");
  const flags = JSON.parse(await read("web/lib/cli-options.json")).questions.map((question) => question.flag);
  assert.ok(commands.length > 10 && generators.length > 3 && flags.length > 10);
  const has = (text) => new RegExp(`${text}(?![\\w-])`).test(reference);
  assert.deepEqual(commands.filter((command) => !has(`praxiflow ${command}`)), [], "commands missing");
  assert.deepEqual(generators.filter((kind) => !has(`add ${kind}`)), [], "generators missing");
  assert.deepEqual(flags.filter((flag) => !has(flag)), [], "answer flags missing");
});

test("every page is served as Markdown with no JSX left", async () => {
  for (const file of sources) {
    const name = pageName(file);
    const markdown = await read(`web/public/docs/${name}.md`);
    const prose = withoutCode(markdown);
    assert.doesNotMatch(prose, /<\/?[A-Za-z][\w.]*(\s[^<>]*)?\/?>|<>|<\/>/, `${name}.md has a tag`);
    assert.doesNotMatch(prose, /^(import|export) |\{\/\*|className=/m, `${name}.md has MDX syntax`);
    assert.doesNotMatch(prose, /\]\((?!https?:|mailto:|#)/, `${name}.md has a relative link`);
    assert.match(markdown, /^# .+\n/, `${name}.md has no title`);
  }
});

/** The /mcp route handler, its TypeScript turned into JavaScript in a temporary folder. */
async function mcpRoute(t) {
  const cache = path.join(root, "node_modules/.cache");
  await mkdir(cache, { recursive: true });
  const folder = await mkdtemp(path.join(cache, "docs-mcp-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const imports = {
    "@/lib/docs-mcp": '"./docs-mcp.mjs"',
    "@/lib/site": '"./site.mjs"',
    "./site": '"./site.mjs"',
    "./docs-search": '"./docs-search.mjs"',
    "./generated/docs.json": '"./docs.json" with { type: "json" }',
  };
  for (const [name, file] of [["route", "web/app/mcp/route.ts"], ["docs-mcp", "web/lib/docs-mcp.ts"], ["docs-search", "web/lib/docs-search.ts"]]) {
    const { outputText } = ts.transpileModule(await read(file), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
    const code = outputText.replace(/from "([^"]+)"/g, (all, from) => (imports[from] ? `from ${imports[from]}` : all));
    await writeFile(path.join(folder, `${name}.mjs`), code);
  }
  await writeFile(path.join(folder, "site.mjs"), `export const SITE_URL = "${SITE}"; export const DOCS_MCP_COMMAND = "connect";`);
  await writeFile(path.join(folder, "docs.json"), await read("web/lib/generated/docs.json"));
  return import(pathToFileURL(path.join(folder, "route.mjs")));
}

test("the docs MCP server answers, and no request is left hanging", { timeout: 10_000 }, async (t) => {
  const { POST, GET } = await mcpRoute(t);
  const post = (body) =>
    POST(
      new Request(`${SITE}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  const call = (id, name, args) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const cancel = { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } };

  const found = await (await post(call(1, "search_docs", { query: "add a resource" }))).json();
  assert.match(found.result.content[0].text, /path: \/docs/);
  // A request cancelled in its own batch is still answered.
  const cancelled = await (await post([call(1, "list_pages", {}), cancel])).json();
  assert.ok(cancelled.result.content[0].text.includes("/docs"));
  assert.equal((await post([cancel])).status, 202);
  assert.equal((await post([])).status, 400);
  assert.equal((await post(Array.from({ length: 6 }, (_, id) => ({ jsonrpc: "2.0", id, method: "ping" })))).status, 400);
  assert.equal((await post("x".repeat(20_000))).status, 413);
  assert.equal(GET().status, 405);
});

test("llms.txt indexes every page and names the docs MCP server", async () => {
  const index = await read("web/public/llms.txt");
  for (const file of sources) assert.ok(index.includes(`${SITE}/docs/${pageName(file)}.md)`), `llms.txt misses ${file}`);
  assert.ok(index.includes(`${SITE}/mcp`));
  assert.doesNotMatch(index, /llms-(full|use)/);
});
