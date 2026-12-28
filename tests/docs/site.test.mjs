import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const read = (file) => readFile(path.join(root, file), "utf8");

// The documentation site and the files agents read are generated from docs/.
execFileSync(process.execPath, [path.join(root, "web/scripts/docs-content.mjs")], { stdio: "pipe" });

/** Pages of docs/ that are Wiki chrome or retired "moved" stubs. */
const NOT_PUBLISHED = ["_Sidebar.md", "_Footer.md", "standard-projects.md", "praxis-pro.md"];

test("every documentation page is on the site, indexed and in the one-file bundle", async () => {
  const pages = (await readdir(path.join(root, "docs")))
    .filter((name) => name.endsWith(".md") && !NOT_PUBLISHED.includes(name))
    .map((name) => name.slice(0, -3));
  const [index, full] = await Promise.all([read("web/public/llms.txt"), read("web/public/llms-full.txt")]);
  for (const page of [...pages, "changelog"]) {
    assert.ok(index.includes(`/docs/${page}.md)`), `llms.txt misses ${page}`);
    const markdown = await read(`web/public/docs/${page}.md`);
    assert.ok(full.includes(markdown), `llms-full.txt misses ${page}`);
  }
});

test("no page keeps a link that only works inside the repository", async () => {
  for (const folder of ["web/content/docs", "web/public/docs"]) {
    for (const name of await readdir(path.join(root, folder))) {
      const text = (await read(`${folder}/${name}`)).replace(/^[ \t]*```[\s\S]*?^[ \t]*```/gm, "");
      const relative = [...text.matchAll(/\]\((?!https?:|mailto:|#|\/docs)([^)\s]+)\)/g)].map((match) => match[1]);
      assert.deepEqual(relative, [], `${folder}/${name}`);
    }
  }
});

test("the bundle for users leaves out how Praxis itself is built", async () => {
  const use = await read("web/public/llms-use.txt");
  assert.ok(use.includes("# Use Praxis with your agent"));
  assert.ok(!use.includes("/docs/repository-map -->"));
});
