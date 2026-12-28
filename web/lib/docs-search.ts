/**
 * Looks things up in the documentation for the MCP server: the pages that
 * scripts/docs-content.mjs wrote to lib/generated/docs.json, held in memory.
 * A caller's path is only ever a key into that list, never a file to read.
 */
import GithubSlugger from "github-slugger";
import docs from "./generated/docs.json";

export type DocsPage = (typeof docs.pages)[number];

export const pages: readonly DocsPage[] = docs.pages;

/** The most one answer holds. */
export const LIMITS = { results: 5, perPage: 2, excerpt: 1500, page: 40_000 } as const;

type Section = { page: DocsPage; heading: string; anchor: string; body: string; words: Map<string, number>; head: Set<string> };

const STOPWORDS = new Set(
  "a an and are as at be by can do does for from how i in is it my of on or our that the this to use what when where which with you your".split(" "),
);

/** Lower-case words, plurals folded, so "resources" finds "resource". */
function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).map((word) => (word.length > 3 ? word.replace(/s$/, "") : word));
}

/** A page cut at its headings; a "#" inside a code block is not one. */
function split(page: DocsPage): Section[] {
  const slugger = new GithubSlugger();
  const parts: { heading: string; anchor: string; lines: string[] }[] = [{ heading: "", anchor: "", lines: [] }];
  let fence = "";
  for (const line of page.markdown.split("\n")) {
    const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    if (mark) fence = !fence ? mark : mark.startsWith(fence) ? "" : fence;
    const heading = !fence && line.match(/^(#{1,4}) +(.+)$/);
    if (!heading) parts[parts.length - 1].lines.push(line);
    else if (heading[1] !== "#") {
      const name = heading[2].replace(/\[([^\]]*)]\([^)]*\)/g, "$1").replace(/[`*\\]/g, "");
      parts.push({ heading: name, anchor: slugger.slug(name), lines: [] });
    }
  }
  return parts.flatMap(({ heading, anchor, lines }) => {
    const body = lines.join("\n").trim();
    if (!body && !heading) return [];
    const counts = new Map<string, number>();
    // Link addresses would match every page on "docs" and "netlify".
    for (const word of words(body.replace(/]\([^)]*\)/g, "]"))) counts.set(word, (counts.get(word) ?? 0) + 1);
    const head = new Set(words(heading || `${page.title} ${page.description}`));
    return [{ page, heading, anchor, body, words: counts, head }];
  });
}

const sections = pages.flatMap(split);

export function search(query: string): { page: DocsPage; heading: string; url: string; excerpt: string }[] {
  const all = [...new Set(words(query))];
  const terms = all.filter((word) => !STOPWORDS.has(word));
  const wanted = terms.length ? terms : all;
  const rarity = new Map(
    wanted.map((term) => [term, Math.log(1 + sections.length / (1 + sections.filter((s) => s.words.has(term) || s.head.has(term)).length))]),
  );
  const phrase = query.trim().toLowerCase();

  const scored = sections.flatMap((section) => {
    const title = new Set(words(`${section.page.title} ${section.page.path}`));
    let score = 0;
    let matched = 0;
    for (const term of wanted) {
      const points = Math.min(section.words.get(term) ?? 0, 4) + (section.head.has(term) ? 6 : 0) + (title.has(term) ? 3 : 0);
      if (points) matched += 1;
      score += points * rarity.get(term)!;
    }
    if (!matched) return [];
    if (phrase.includes(" ") && `${section.heading}\n${section.body}`.toLowerCase().includes(phrase)) score += 10;
    return [{ section, score: score * (matched / wanted.length) ** 2 }];
  });

  const taken = new Map<string, number>();
  const found = [];
  for (const { section } of scored.sort((a, b) => b.score - a.score)) {
    const count = taken.get(section.page.path) ?? 0;
    if (count >= LIMITS.perPage) continue;
    taken.set(section.page.path, count + 1);
    found.push({
      page: section.page,
      heading: section.heading,
      url: section.anchor ? `${section.page.path}#${section.anchor}` : section.page.path,
      excerpt: section.body.length > LIMITS.excerpt ? `${section.body.slice(0, LIMITS.excerpt)}…` : section.body,
    });
    if (found.length === LIMITS.results) break;
  }
  return found;
}

/** "/docs/stacks/express", "stacks/express.md" and the full address all name the same page. */
export function findPage(path: string): DocsPage | undefined {
  const name = path
    .trim()
    .replace(/^https?:\/\/[^/]*/i, "")
    .split(/[?#]/)[0]
    .split("/")
    .filter(Boolean)
    .join("/")
    .replace(/\.mdx?$/i, "")
    .replace(/^docs(\/|$)/, "")
    .replace(/^index$/, "");
  const route = name ? `/docs/${name}` : "/docs";
  return pages.find((page) => page.path === route);
}
