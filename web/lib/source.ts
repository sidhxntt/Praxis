import { applyMdxPreset } from "fumadocs-mdx/config";
import { defineDocs } from "fumadocs-mdx/macro";
import { remarkMdxMermaid } from "fumadocs-core/mdx-plugins/remark-mdx-mermaid";
import { loader } from "fumadocs-core/source";

// content/docs is generated from the repository's docs/ by scripts/docs-content.mjs.
const docs = defineDocs({
  dir: "content/docs",
  docs: {
    files: ["**/*.md"],
    async: false,
    mdxOptions: applyMdxPreset({ remarkPlugins: [remarkMdxMermaid] }),
  },
});

export const source = loader({ baseUrl: "/docs", source: docs.toFumadocsSource() });
