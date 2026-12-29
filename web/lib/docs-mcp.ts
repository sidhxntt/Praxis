/** The documentation as an MCP server: three read-only tools, served at /mcp. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { findPage, LIMITS, pages, search } from "./docs-search";
import { SITE_URL } from "./site";

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const reply = (text: string, isError = false) => ({ content: [{ type: "text" as const, text }], ...(isError && { isError }) });

export function createDocsServer() {
  const server = new McpServer(
    { name: "praxis-docs", version: "1.0.0" },
    {
      instructions:
        "The documentation of Praxis (npm: praxiflow), the CLI that creates projects and keeps their architecture enforced. Search it with search_docs, then read the whole page with read_page before acting on it. Before you promise or describe a feature, read /docs/help/limits: it lists what Praxis covers and what is left to the user. Do not claim a feature, command or flag that the documentation does not show.",
    },
  );

  server.registerTool(
    "search_docs",
    {
      title: "Search the Praxis docs",
      description: `Search the Praxis (praxiflow) documentation. Returns the best ${LIMITS.results} matching sections with their page paths. Use it to find out how Praxis works: creating projects, generators, verify, stacks, deployment, CLI and configuration. Before promising a feature, read /docs/help/limits.`,
      inputSchema: { query: z.string().trim().min(1).max(200).describe("What to look for, for example: add a resource") },
      annotations,
    },
    async ({ query }) => {
      const found = search(query);
      if (!found.length) return reply("Nothing matched. Try other words, or list_pages() to see every page.");
      return reply(
        found
          .map(({ page, heading, url, excerpt }) => `## ${page.title}${heading ? ` > ${heading}` : ""}\npath: ${url}\n\n${excerpt}`)
          .join("\n\n---\n\n"),
      );
    },
  );

  server.registerTool(
    "read_page",
    {
      title: "Read a Praxis docs page",
      description: "Read one documentation page as Markdown. The path is one that search_docs or list_pages gave, for example /docs/reference/cli. Read /docs/help/limits before promising a feature.",
      inputSchema: { path: z.string().trim().min(1).max(200).describe("Page path, for example /docs/get-started/quickstart") },
      annotations,
    },
    async ({ path }) => {
      const page = findPage(path);
      if (!page) {
        return reply(`No page at "${path}". The pages are:\n${pages.map((item) => item.path).join("\n")}`, true);
      }
      if (page.markdown.length <= LIMITS.page) return reply(page.markdown);
      const file = page.path.slice("/docs/".length) || "index";
      return reply(`${page.markdown.slice(0, LIMITS.page)}\n\n[Cut here. The whole page: ${SITE_URL}/docs/${file}.md]`);
    },
  );

  server.registerTool(
    "list_pages",
    { title: "List the Praxis docs pages", description: "Every documentation page: its path, title and what it is about. Read /docs/help/limits before promising a feature.", annotations },
    async () => {
      let section = "";
      const lines = pages.flatMap((page) => {
        const head = page.section === section ? [] : [`\n## ${(section = page.section)}`];
        return [...head, `${page.path} - ${page.title}${page.description ? `: ${page.description}` : ""}`];
      });
      return reply(lines.join("\n").trim());
    },
  );

  return server;
}
