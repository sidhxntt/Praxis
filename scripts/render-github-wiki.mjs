#!/usr/bin/env node

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = resolve(repositoryRoot, "docs");
const outputRoot = process.argv[2] ? resolve(process.argv[2]) : undefined;
const repositoryUrl = "https://github.com/sidhxntt/Praxis";

if (!outputRoot) {
  console.error("Usage: node scripts/render-github-wiki.mjs <wiki-directory>");
  process.exit(2);
}

const pages = [
  ["index.md", "Home.md"],
  ["overview.md", "Overview.md"],
  ["core-internals.md", "Core-Internals.md"],
  ["template-architecture.md", "Template-Architecture.md"],
  ["architecture.md", "Architecture.md"],
  ["terminology.md", "Terminology.md"],
  ["repository-map.md", "Repository-Map.md"],
  ["code-architecture.md", "Code-Architecture.md"],
  ["generation-pipeline.md", "Generation-Pipeline.md"],
  ["manifest-system.md", "Manifest-System.md"],
  ["layout-contract.md", "Layout-Contract.md"],
  ["agent-foundation.md", "Agent-Foundation.md"],
  ["design-kit.md", "Design-Kit.md"],
  ["project-shapes.md", "Project-Shapes.md"],
  ["server-backends.md", "Server-Backends.md"],
  ["migration-from-1x.md", "Migration-From-1x.md"],
  // Retired 1.x pages, kept as "moved" stubs so existing Wiki links keep working.
  ["standard-projects.md", "Standard-Projects.md"],
  ["praxis-pro.md", "Praxis-Pro.md"],
  ["standard-frontend-architecture.md", "Standard-Frontend-Architecture.md"],
  ["express-architecture.md", "Express-Architecture.md"],
  ["fullstack-architecture.md", "Fullstack-Architecture.md"],
  ["django-architecture.md", "Django-Architecture.md"],
  ["gin-architecture.md", "Gin-Architecture.md"],
  ["capability-architecture.md", "Capability-Architecture.md"],
  ["compose-architecture.md", "Compose-Architecture.md"],
  ["kubernetes-architecture.md", "Kubernetes-Architecture.md"],
  ["terraform-architecture.md", "Terraform-Architecture.md"],
  ["serverless-architecture.md", "Serverless-Architecture.md"],
  ["extending-generated-projects.md", "Extending-Generated-Projects.md"],
  ["getting-started.md", "Getting-Started.md"],
  ["using-with-agents.md", "Using-With-Agents.md"],
  ["configuration.md", "Configuration.md"],
  ["troubleshooting.md", "Troubleshooting.md"],
  ["cli-commands.md", "CLI-Commands.md"],
  ["generated-backends.md", "Generated-Backends.md"],
  ["ui-templates.md", "UI-Templates.md"],
  ["hero-porting.md", "Hero-Porting.md"],
  ["testing.md", "Testing.md"],
  ["agent-evaluation.md", "Agent-Evaluation.md"],
  ["agent-guide.md", "Agent-Guide.md"],
  ["template-agent-guide.md", "Template-Agent-Guide.md"],
  ["wiki-publishing.md", "Wiki-Publishing.md"],
  ["edge-case-status.md", "Edge-Case-Status.md"],
  ["_Sidebar.md", "_Sidebar.md"],
  ["_Footer.md", "_Footer.md"],
];

const pageNames = new Map(
  pages.map(([source, destination]) => [source, destination.replace(/\.md$/, "")]),
);

function rewriteLinks(markdown, source) {
  return markdown.replace(/\[([^\]]+)]\(([^)\s]+)\)/g, (full, text, href) => {
    if (/^(?:https?:|mailto:|#)/i.test(href)) return full;

    const [hrefPath, anchor = ""] = href.split("#", 2);
    const docsTarget = posix.normalize(posix.join(posix.dirname(source), hrefPath));
    const pageName = pageNames.get(docsTarget);
    if (pageName) {
      return anchor
        ? `[${text}](${pageName}#${anchor})`
        : `[[${text}|${pageName}]]`;
    }

    const repositoryPath = posix.normalize(
      posix.join("docs", posix.dirname(source), hrefPath),
    );
    if (repositoryPath.startsWith("../")) return full;
    const view = hrefPath.endsWith("/") ? "tree" : "blob";
    const suffix = anchor ? `#${anchor}` : "";
    return `[${text}](${repositoryUrl}/${view}/main/${repositoryPath}${suffix})`;
  });
}

await mkdir(outputRoot, { recursive: true });
for (const [source, destination] of pages) {
  const contents = await readFile(resolve(sourceRoot, source), "utf8");
  const rendered = source === "index.md"
    ? rewriteLinks(contents.replace(/^# Praxis documentation$/m, "# Praxis"), source)
    : rewriteLinks(contents, source);
  await writeFile(resolve(outputRoot, destination), rendered);
}

console.log(`Rendered ${pages.length} GitHub Wiki pages into ${outputRoot}`);
