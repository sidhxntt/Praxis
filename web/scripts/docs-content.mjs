/**
 * Writes what agents read from the pages in web/docs/. Runs before `dev` and
 * `build`; everything it writes is gitignored:
 *   web/public/docs/<path>.md   each page as plain Markdown (no JSX)
 *   web/public/llms.txt         a short index of the pages
 *   web/lib/generated/docs.json the pages for the docs MCP server, bundled into it
 * The order comes from the meta.json files, so it matches the sidebar.
 */
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { frontmatter } from "fumadocs-core/content/md/frontmatter";
import remarkGfm from "remark-gfm";
import remarkMdx from "remark-mdx";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";
import { unified } from "unified";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docs = join(web, "docs");
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://praxissflow.netlify.app").replace(/\/$/, "");

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMdx)
  .use(remarkStringify, { bullet: "-", fences: true, rule: "-", listItemIndent: "one", resourceLink: true });

/** Every file below `folder` as a slash path without its extension. */
async function pageFiles(folder) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await pageFiles(path)));
    else if (entry.name.endsWith(".mdx")) found.push(relative(docs, path).split(sep).join("/").slice(0, -4));
  }
  return found;
}

const readMeta = async (folder) => JSON.parse(await readFile(join(docs, folder, "meta.json"), "utf8"));

/** The pages in sidebar order, each with the heading it appears under. */
async function navigation() {
  const pages = [];
  let section = "Docs";
  for (const item of (await readMeta("")).pages) {
    const separator = item.match(/^---(.+)---$/);
    if (separator) section = separator[1];
    else if (item.startsWith("...")) {
      const folder = item.slice(3);
      for (const name of (await readMeta(folder)).pages) pages.push({ file: `${folder}/${name}`, section });
    } else pages.push({ file: item, section });
  }
  return pages;
}

const route = (file) => (file === "index" ? "/docs" : `/docs/${file.replace(/\/index$/, "")}`);

/** An absolute address; a link to another page points at its Markdown. */
function absolute(href, pageUrl, routes) {
  if (/^(?:[a-z][a-z0-9+.-]*:|#)/i.test(href)) return href;
  const url = new URL(href, `${SITE}${pageUrl}`);
  const file = routes.get(url.pathname.replace(/\/$/, ""));
  return file ? `${SITE}/docs/${file}.md${url.hash}` : url.href;
}

const text = (value) => ({ type: "text", value });
const paragraph = (...children) => ({ type: "paragraph", children });
const strong = (value) => ({ type: "strong", children: [text(value)] });

const CALLOUTS = { info: "Note", warn: "Warning", warning: "Warning", error: "Important", success: "Tip", idea: "Tip" };
const PHRASING = new Set(["text", "inlineCode", "link", "emphasis", "strong", "delete", "break", "image", "html"]);

/** A component's attribute: a string, or a literal such as items={["a", "b"]}. */
function attribute(node, name) {
  const found = node.attributes.find((item) => item.name === name);
  if (!found) return undefined;
  if (found.value === null) return true;
  if (typeof found.value === "string") return found.value;
  const literal = (expression) => {
    if (expression?.type === "Literal") return expression.value;
    if (expression?.type === "ArrayExpression") return expression.elements.map(literal);
    throw new Error(`<${node.name} ${name}>: only literal values can be turned into Markdown`);
  };
  return literal(found.value.data?.estree?.body[0]?.expression);
}

/** Text left inside a component on its own line is a paragraph of its own. */
function blocks(children) {
  const out = [];
  let run;
  for (const child of children) {
    if (PHRASING.has(child.type)) {
      if (!run) out.push((run = paragraph()));
      run.children.push(child);
    } else {
      run = undefined;
      out.push(child);
    }
  }
  return out;
}

/** <Card>one line</Card> parses as a paragraph around the component: lift it out. */
function lift(nodes) {
  return nodes.flatMap((node) => {
    if (node.type !== "paragraph") return [node];
    const meaningful = node.children.filter((child) => child.type !== "text" || child.value.trim());
    const only = meaningful.length && meaningful.every((child) => child.type === "mdxJsxTextElement" && /^[A-Z]/.test(child.name));
    return only ? meaningful.map((child) => ({ ...child, type: "mdxJsxFlowElement" })) : [node];
  });
}

/** Turns the pages' components into plain Markdown nodes. */
function convert(nodes, context, items) {
  return lift(nodes).flatMap((node, index, siblings) => {
    if (node.type === "mdxjsEsm") return [];
    if (node.type === "mdxFlowExpression" || node.type === "mdxTextExpression") {
      const expression = node.data?.estree?.body[0]?.expression;
      if (!expression) return []; // a comment
      if (expression.type === "Literal") return [text(String(expression.value))];
      throw new Error(`{${node.value}} cannot be turned into Markdown`);
    }
    if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
      return component(node, context, items, siblings, index);
    }
    if (node.type === "link" || node.type === "image" || node.type === "definition") {
      node.url = absolute(node.url, context.url, context.routes);
    }
    if (node.children) node.children = convert(node.children, context, items);
    return [node];
  });
}

function component(node, context, items, siblings, index) {
  const name = node.name;
  if (name === "br") return [{ type: "break" }];
  if (name === "Tabs") return convert(node.children, context, attribute(node, "items"));
  const inner = () => convert(node.children, context, items);
  if (!name || /^[a-z]/.test(name)) return inner();

  switch (name) {
    case "Callout": {
      const type = attribute(node, "type") ?? "info";
      const title = attribute(node, "title");
      const label = title ? `${CALLOUTS[type] ?? "Note"}: ${title}` : (CALLOUTS[type] ?? "Note");
      return [{ type: "blockquote", children: [paragraph(strong(label)), ...blocks(inner())] }];
    }
    case "Steps": {
      const steps = lift(node.children).filter((child) => child.name === "Step");
      if (steps.length !== lift(node.children).length) return blocks(inner());
      const children = steps.map((step) => ({ type: "listItem", spread: true, children: blocks(convert(step.children, context, items)) }));
      return [{ type: "list", ordered: true, start: 1, spread: true, children }];
    }
    case "Step":
      return blocks(inner());
    case "ThenPaste": // the swap to the first prompt is the site's; Markdown keeps the commands
      return blocks(inner());
    case "Tab": {
      const position = siblings.slice(0, index).filter((sibling) => sibling.name === "Tab").length;
      const label = attribute(node, "value") ?? items?.[position] ?? `Option ${position + 1}`;
      return [paragraph(strong(String(label))), ...blocks(inner())];
    }
    case "Cards": {
      const children = lift(node.children).flatMap((card) => {
        if (card.name !== "Card") return [];
        const title = text(String(attribute(card, "title") ?? "Page"));
        const href = attribute(card, "href");
        const head = href
          ? { type: "link", url: absolute(href, context.url, context.routes), children: [title] }
          : { type: "strong", children: [title] };
        const [first, ...rest] = blocks(convert(card.children, context, items));
        const description = attribute(card, "description");
        const summary = description ? [text(String(description))] : first?.type === "paragraph" ? first.children : [];
        const lead = paragraph(head, ...(summary.length ? [text(": "), ...summary] : []));
        const others = !description && first?.type === "paragraph" ? rest : [first, ...rest].filter(Boolean);
        return [{ type: "listItem", spread: false, children: [lead, ...others] }];
      });
      return [{ type: "list", ordered: false, spread: false, children }];
    }
    default:
      throw new Error(`<${name}> has no Markdown form: add one in web/scripts/docs-content.mjs`);
  }
}

async function page({ file, section }, routes) {
  const source = await readFile(join(docs, `${file}.mdx`), "utf8");
  try {
    const { data, content } = frontmatter(source);
    const title = data?.title;
    if (!title) throw new Error("the page needs a title in its frontmatter");
    const tree = processor.parse(content);
    tree.children = convert(tree.children, { url: route(file), routes });
    const body = processor.stringify(tree).trim();
    return {
      path: route(file),
      url: `${SITE}${route(file)}`,
      file,
      title: String(title),
      description: String(data.description ?? ""),
      section,
      markdown: `# ${title}\n\n${body}\n`,
    };
  } catch (error) {
    throw new Error(`web/docs/${posix.normalize(file)}.mdx: ${error.message}`, { cause: error });
  }
}

const order = await navigation();
const files = await pageFiles(docs);
const unlisted = files.filter((file) => !order.some((entry) => entry.file === file));
if (unlisted.length) throw new Error(`Add to a meta.json: ${unlisted.join(", ")}`);
const missing = order.filter((entry) => !files.includes(entry.file));
if (missing.length) throw new Error(`In a meta.json without a page: ${missing.map((entry) => entry.file).join(", ")}`);

const routes = new Map(order.map(({ file }) => [route(file), file]));
const pages = [];
for (const entry of order) pages.push(await page(entry, routes));

const markdownOut = join(web, "public", "docs");
await rm(markdownOut, { recursive: true, force: true });
for (const { file, markdown } of pages) {
  await mkdir(dirname(join(markdownOut, file)), { recursive: true });
  await writeFile(join(markdownOut, `${file}.md`), markdown);
}

const index = [];
let heading;
for (const { section, title, file, description } of pages) {
  if (section !== heading) index.push(`\n## ${(heading = section)}\n`);
  index.push(`- [${title}](${SITE}/docs/${file}.md)${description ? `: ${description}` : ""}`);
}
await writeFile(
  join(web, "public", "llms.txt"),
  `# Praxis

> Praxis (npm: praxiflow) is a free, source-available CLI that gives a project and its coding agents one production-ready architecture and keeps it enforced.

## Start a project from an idea

Add the "praxis" connector at ${SITE}/praxis/mcp (streamable HTTP, read-only, no login). It takes you from an idea to a project: PRD, approval, the builder's questions, template choice, plan and the create command, and it reads these docs.

## Docs MCP server

"praxis-docs" at ${SITE}/mcp (streamable HTTP, read-only, no login) has these pages as tools: search_docs(query), read_page(path) and list_pages().

- Claude Code: \`claude mcp add --transport http praxis-docs ${SITE}/mcp\`
- Codex: \`codex mcp add praxis-docs --url ${SITE}/mcp\`
- Any other MCP client: add a streamable HTTP server with the URL ${SITE}/mcp
${index.join("\n")}
`,
);

const generated = join(web, "lib", "generated");
await mkdir(generated, { recursive: true });
await writeFile(
  join(generated, "docs.json"),
  `${JSON.stringify({ pages: pages.map(({ path, url, title, description, section, markdown }) => ({ path, url, title, description, section, markdown })) })}\n`,
);

console.log(`Docs: ${pages.length} pages as Markdown, llms.txt and the MCP server's index`);
