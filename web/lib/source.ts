import { applyMdxPreset } from "fumadocs-mdx/config";
import { defineDocs } from "fumadocs-mdx/macro";
import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins/remark-mdx-mermaid";
import { loader } from "fumadocs-core/source";

// The site's documentation: the MDX pages in web/docs/, ordered by their meta.json files.
const docs = defineDocs({
  dir: "docs",
  docs: {
    files: ["**/*.mdx"],
    async: false,
    mdxOptions: applyMdxPreset({
      remarkPlugins: [remarkMdxMermaid],
      // Search shows the words inside a component, not its tag.
      remarkStructureOptions: { filterElement: () => false },
    }),
  },
  meta: {
    files: ["**/meta.json"],
  },
});

export const source = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
  // In the sidebar the first page reads "Introduction", under "Get started".
  pageTree: { transformers: [{ file: (node) => (node.url === "/docs" ? { ...node, name: "Introduction" } : node) }] },
});
