/**
 * Builds the documentation site's content from the repository's docs/ folder,
 * which stays the only source. Writes, all gitignored:
 *   web/content/docs/   the pages Fumadocs compiles, and their order
 *   web/public/docs/    each page as plain Markdown, for agents
 *   web/public/llms*.txt  the index and the whole documentation in one file
 * Navigation comes from docs/_Sidebar.md, so the site and the Wiki agree.
 */
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(web, "..");
const docs = join(root, "docs");
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://praxissflow.netlify.app").replace(/\/$/, "");
const REPO = "https://github.com/sidhxntt/Praxis";

/** Retired 1.x "moved" stubs and Wiki chrome: not pages of the site. */
const NOT_PUBLISHED = new Set(["_Sidebar.md", "_Footer.md", "standard-projects.md", "praxis-pro.md"]);
/** Pages the site has and the Wiki does not. */
const RELEASES = [
  { file: "docs/release-notes-2.0.0.md", slug: "release-notes-2.0.0", label: "Release notes 2.0.0" },
  { file: "cli/CHANGELOG.md", slug: "changelog", label: "Changelog" },
];
const SECTION_NAMES = {
  Praxis: "Using Praxis",
  "Praxis Template Architecture": "Generated projects",
  "Praxis Core Internals": "Praxis internals",
  "Agent context": "Agent context",
};
/** The order on the site: people who use Praxis come before people who change it. */
const SECTION_ORDER = ["Using Praxis", "Generated projects", "Agent context", "Praxis internals", "Releases"];
/** What llms-use.txt holds: everything except how Praxis itself is built. */
const FOR_USERS = new Set(["Using Praxis", "Generated projects"]);

async function sections() {
  const sidebar = await readFile(join(docs, "_Sidebar.md"), "utf8");
  const found = new Map();
  let current;
  for (const line of sidebar.split("\n")) {
    const heading = line.match(/^## (.+)$/);
    if (heading) {
      current = SECTION_NAMES[heading[1].trim()];
      if (!current) throw new Error(`docs/_Sidebar.md: section "${heading[1]}" has no site name`);
      found.set(current, []);
      continue;
    }
    const item = line.match(/^- \[\[([^|\]]+)\|([^\]]+)\]\]/);
    if (!item) continue;
    const slug = item[2] === "Home" ? "index" : item[2].toLowerCase();
    found.get(current).push({ file: `docs/${slug}.md`, slug, label: item[1] });
  }
  found.set("Releases", RELEASES);
  return SECTION_ORDER.map((name) => ({ name, pages: found.get(name) ?? [] }));
}

/** Calls `change` on the text outside fenced code blocks. */
function outsideCode(markdown, change) {
  return markdown
    .split(/(^[ \t]*(?:```|~~~)[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$)/m)
    .map((part, index) => (index % 2 ? part : change(part)))
    .join("");
}

function rewriteLinks(markdown, file, pageUrl) {
  return outsideCode(markdown, (text) =>
    text.replace(/(!?)\[((?:[^\][]|\[[^\]]*])*)]\(([^)\s]+)\)/g, (full, image, label, href) => {
      if (/^(?:https?:|mailto:|#)/i.test(href)) return full;
      const [path, anchor] = href.split("#", 2);
      const target = posix.normalize(posix.join(posix.dirname(file), path));
      const suffix = anchor ? `#${anchor}` : "";
      if (pageUrl.has(target)) return `[${label}](${pageUrl.get(target)}${suffix})`;
      if (target.startsWith("../")) return full;
      if (image) return `![${label}](${REPO.replace("github.com", "raw.githubusercontent.com")}/main/${target})`;
      const view = path.endsWith("/") ? "tree" : "blob";
      return `[${label}](${REPO}/${view}/main/${target}${suffix})`;
    }),
  );
}

const plain = (text) =>
  text
    .replace(/!?\[((?:[^\][]|\[[^\]]*])*)]\([^)]*\)/g, "$1")
    .replace(/[*`]|<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** A linked heading would nest one link in another, which breaks the page. */
function refuseLinkedHeadings(markdown, file) {
  outsideCode(markdown, (text) => {
    const linked = text.match(/^#{2,6} .*]\(.*$/m);
    if (linked) throw new Error(`${file}: put the link below the heading, not in it: ${linked[0]}`);
    return text;
  });
}

function parse(markdown, fallback) {
  const heading = markdown.match(/^# (.+)$/m);
  const title = heading ? plain(heading[1]) : fallback;
  const body = heading ? markdown.replace(heading[0], "").replace(/^\s+/, "") : markdown;
  const paragraph = body.split(/\n\s*\n/).find((block) => /^[A-Za-z*`[]/.test(block.trim()));
  let description = paragraph ? plain(paragraph) : "";
  if (description.length > 180) description = `${description.slice(0, 180).replace(/\s+\S*$/, "")}…`;
  return { title, body, description };
}

const nav = await sections();
const listed = new Set(nav.flatMap((section) => section.pages.map((page) => page.file)));
const unlisted = (await readdir(docs))
  .filter((name) => name.endsWith(".md") && !NOT_PUBLISHED.has(name) && !listed.has(`docs/${name}`));
if (unlisted.length) throw new Error(`Add to docs/_Sidebar.md: ${unlisted.join(", ")}`);

const route = (slug) => (slug === "index" ? "/docs" : `/docs/${slug}`);
const siteUrls = new Map([...listed].map((file) => [file, ""]));
const agentUrls = new Map();
for (const { pages } of nav) {
  for (const page of pages) {
    siteUrls.set(page.file, route(page.slug));
    agentUrls.set(page.file, `${SITE}/docs/${page.slug}.md`);
  }
}

const content = join(web, "content", "docs");
const markdownOut = join(web, "public", "docs");
for (const folder of [content, markdownOut]) {
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
}

const order = [];
const index = [];
const bundles = { full: [], use: [] };
for (const { name, pages } of nav) {
  order.push(`---${name}---`);
  index.push(`\n## ${name}\n`);
  for (const page of pages) {
    const source = await readFile(join(root, page.file), "utf8");
    refuseLinkedHeadings(source, page.file);
    const { title, body, description } = parse(source, page.label);
    order.push(page.slug);
    await writeFile(
      join(content, `${page.slug}.md`),
      `---\ntitle: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(description)}\n---\n\n${rewriteLinks(body, page.file, siteUrls)}`,
    );
    const forAgent = `# ${title}\n\n${rewriteLinks(body, page.file, agentUrls).trim()}\n`;
    await writeFile(join(markdownOut, `${page.slug}.md`), forAgent);
    index.push(`- [${page.label}](${agentUrls.get(page.file)})${description ? `: ${description}` : ""}`);
    const entry = `<!-- ${SITE}${route(page.slug)} -->\n\n${forAgent}`;
    bundles.full.push(entry);
    if (FOR_USERS.has(name)) bundles.use.push(entry);
  }
}
await writeFile(join(content, "meta.json"), `${JSON.stringify({ pages: order }, null, 2)}\n`);

const intro = `# Praxis

> Praxis (npm: praxiflow) is a free, open-source CLI that gives a project and its coding agents one production-ready architecture and keeps it enforced.`;
await writeFile(
  join(web, "public", "llms.txt"),
  `${intro}

Whole documentation in one file:
- [Using Praxis](${SITE}/llms-use.txt): what you need to build with Praxis
- [Everything](${SITE}/llms-full.txt): also how Praxis itself works, and the changelog
${index.join("\n")}
`,
);
const bundle = (what, pages) => `${intro}\n\n${what}\n\n---\n\n${pages.join("\n---\n\n")}`;
await writeFile(join(web, "public", "llms-full.txt"), bundle("The complete Praxis documentation.", bundles.full));
await writeFile(join(web, "public", "llms-use.txt"), bundle("The documentation for building with Praxis.", bundles.use));

const size = (pages) => `${Math.round(pages.join("").length / 4 / 1000)}k tokens`;
console.log(`Docs: ${bundles.full.length} pages (${size(bundles.full)}), ${bundles.use.length} for users (${size(bundles.use)})`);
