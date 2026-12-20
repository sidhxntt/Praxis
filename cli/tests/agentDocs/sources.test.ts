import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { summarizePaths } from "../../src/agentDocs/modules";
import { readCiSteps, readComposeServices, readMakeTargets } from "../../src/agentDocs/project";
import {
  MODULE_FAMILY_PAGES,
  pageForModule,
  STACK_RULES,
  wikiUrl,
} from "../../src/agentDocs/knowledge";

const repository = path.resolve(__dirname, "../../..");
const templatesRoot = path.resolve(__dirname, "../../templates");
describe("knowledge copied from the Praxis docs", () => {
  it("uses the extension rules from docs/extending-generated-projects.md verbatim", () => {
    const doc = readFileSync(path.join(repository, "docs/extending-generated-projects.md"), "utf8");
    for (const [title, rules] of Object.entries(STACK_RULES)) {
      const start = doc.indexOf(`\n## ${title}\n`);
      expect(start, `section "${title}" in the doc`).toBeGreaterThan(-1);
      const end = doc.indexOf("\n## ", start + 1);
      const bullets = doc
        .slice(start, end)
        .split("\n")
        .filter((line) => line.startsWith("- "))
        .map((line) => line.slice(2));
      expect(bullets, title).toEqual([...rules]);
    }
  });

  it("maps every module family to the page docs/template-context.json gives it", () => {
    const context = JSON.parse(readFileSync(path.join(repository, "docs/template-context.json"), "utf8")) as {
      moduleFamilies: Array<{ prefix: string; bundle: string }>;
      bundles: Record<string, { pages: string[] }>;
      wikiBaseUrl: string;
    };
    expect(MODULE_FAMILY_PAGES.map(([prefix, page]) => [prefix, page])).toEqual(
      context.moduleFamilies.map(({ prefix, bundle }) => [prefix, context.bundles[bundle].pages[0]]),
    );
    expect(wikiUrl("docs/express-architecture.md")).toBe(`${context.wikiBaseUrl}/Express-Architecture`);
  });

  it("builds wiki links with the names the wiki renderer publishes", () => {
    const renderer = readFileSync(path.join(repository, "scripts/render-github-wiki.mjs"), "utf8");
    const published = new Map(
      [...renderer.matchAll(/\["([\w-]+\.md)", "([\w-]+)\.md"\]/g)].map((match) => [match[1], match[2]]),
    );
    const pages = new Set([...MODULE_FAMILY_PAGES.map(([, page]) => page), "docs/extending-generated-projects.md"]);
    for (const page of pages) {
      expect(wikiUrl(page), page).toBe(`https://github.com/sidhxntt/Praxis/wiki/${published.get(path.basename(page))}`);
    }
  });

  it("knows a documentation page for every template module", async () => {
    const modules = (await readdir(templatesRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && entry.name !== "ui.catalog")
      .map((entry) => entry.name);
    for (const id of modules) expect(pageForModule(id), id).toBeDefined();
  });
});

describe("project readers", () => {
  it("reads single-line and block run steps, names and actions from a workflow", () => {
    const steps = readCiSteps([
      "jobs:",
      "  check:",
      "    name: Check",
      "    steps:",
      "      - uses: actions/checkout@abc # v4",
      "        with:",
      "          fetch-depth: 0",
      "      - name: Require a file",
      "        run: |",
      "          test -f go.sum",
      "          echo ok",
      "      - run: go vet ./...",
      "      - name: Lint",
      "        run: \"npm run lint\"",
    ].join("\n"));
    expect(steps).toEqual([
      { uses: "actions/checkout@abc # v4" },
      { name: "Require a file", run: "test -f go.sum\necho ok" },
      { run: "go vet ./..." },
      { name: "Lint", run: "npm run lint" },
    ]);
  });

  it("reads Makefile targets and Compose services", () => {
    expect(readMakeTargets(".PHONY: a b\nVAR := 1\ndeps:\n\tgo mod tidy\ntest:\n\tgo test ./...\n")).toEqual(["deps", "test"]);
    expect(readComposeServices("name: x\nservices:\n  api:\n    image: a\n  db:\n    image: b\nvolumes:\n  data:\n")).toEqual(["api", "db"]);
  });

  it("groups long file lists by folder and keeps short ones whole", () => {
    expect(summarizePaths(["a.ts", "b.ts"])).toEqual([{ path: "a.ts" }, { path: "b.ts" }]);
    expect(summarizePaths(["x/1", "x/2", "x/3", "y/1", "z.md", "w/a/1", "w/a/2"])).toEqual([
      { path: "z.md" },
      { path: "w/a", count: 2 },
      { path: "x", count: 3 },
      { path: "y/1" },
    ]);
  });
});
