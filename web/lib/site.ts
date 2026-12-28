import type { Metadata } from "next";
import { products, type ProductKey } from "./products";
import { faqs } from "./faqs";

/** The canonical origin. Override with NEXT_PUBLIC_SITE_URL (e.g. for a custom domain). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://praxissflow.netlify.app").replace(/\/$/, "");

export const REPO_URL = "https://github.com/sidhxntt/Praxis";
export const NPM_URL = "https://www.npmjs.com/package/praxiflow";
export const AUTHOR = { name: "sidhxntt", url: "https://github.com/sidhxntt" };

/** The documentation as an MCP server (app/mcp/route.ts), and how to connect it to Claude Code. */
export const DOCS_MCP_URL = `${SITE_URL}/mcp`;
/** How each kind of agent adds the docs server. Every agent is equal here: none is the default elsewhere. */
export const DOCS_MCP_CLIENTS = [
  { id: "claude", label: "Claude Code", text: `claude mcp add --transport http praxis-docs ${DOCS_MCP_URL}` },
  { id: "codex", label: "Codex", text: `codex mcp add praxis-docs --url ${DOCS_MCP_URL}` },
  {
    id: "other",
    label: "Other",
    text: `{
  "mcpServers": {
    "praxis-docs": { "type": "http", "url": "${DOCS_MCP_URL}" }
  }
}`,
  },
] as const;

export const seo = {
  praxis: {
    path: "/",
    title: "Praxis — The architecture foundation for agentic development",
    shortTitle: "Praxis",
    description:
      "Praxis is a free, source-available CLI (praxiflow) that gives a project and its coding agents one production-ready architecture and keeps it enforced: Express, Django or Gin with PostgreSQL, or Convex and Supabase, with Next.js, Vite React, Vue, Astro or Angular frontends, an architecture record, feature generators, verify and MCP tools.",
    keywords: [
      "architecture for AI coding agents",
      "agentic development",
      "Claude Code",
      "MCP server",
      "production-ready backend",
      "project generator",
      "Express TypeScript",
      "Django REST framework",
      "Go Gin",
      "Convex",
      "Supabase",
      "Next.js starter",
      "architecture enforcement",
      "Docker Compose",
      "Kubernetes manifests",
      "Terraform",
      "praxis.config.json",
      "praxiflow",
    ],
  },
} as const;

export function pageMetadata(product: ProductKey): Metadata {
  const s = seo[product];
  const url = `${SITE_URL}${s.path === "/" ? "" : s.path}`;
  return {
    title: { absolute: s.title },
    description: s.description,
    keywords: [...s.keywords],
    alternates: { canonical: s.path },
    openGraph: {
      type: "website",
      url,
      siteName: "Praxis",
      title: s.title,
      description: s.description,
      locale: "en_US",
    },
    twitter: {
      card: "summary_large_image",
      title: s.title,
      description: s.description,
    },
  };
}

/** schema.org graph for a product page: the software, the site, its FAQ and its breadcrumb. */
export function structuredData(product: ProductKey) {
  const s = seo[product];
  const p = products[product];
  const url = `${SITE_URL}${s.path === "/" ? "/" : s.path}`;
  const breadcrumb = [{ name: "Praxis", item: `${SITE_URL}/` }];

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: "Praxis",
        alternateName: ["praxiflow"],
        inLanguage: "en",
        publisher: { "@id": `${SITE_URL}/#author` },
      },
      {
        "@type": "Person",
        "@id": `${SITE_URL}/#author`,
        name: AUTHOR.name,
        url: AUTHOR.url,
        sameAs: [AUTHOR.url, REPO_URL],
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${url}#software`,
        name: p.name,
        description: s.description,
        url,
        applicationCategory: "DeveloperApplication",
        applicationSubCategory: "Architecture foundation for agentic development",
        operatingSystem: "macOS, Linux, Windows (Node.js 20 or later)",
        softwareRequirements: "Node.js >= 20",
        installUrl: NPM_URL,
        downloadUrl: NPM_URL,
        license: "https://polyformproject.org/licenses/shield/1.0.0",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        author: { "@id": `${SITE_URL}/#author` },
        sameAs: [REPO_URL, NPM_URL],
        featureList: p.features.map(([title]) => title),
      },
      {
        "@type": "SoftwareSourceCode",
        "@id": `${SITE_URL}/#source`,
        name: "Praxis",
        codeRepository: REPO_URL,
        programmingLanguage: "TypeScript",
        runtimePlatform: "Node.js",
        license: "https://polyformproject.org/licenses/shield/1.0.0",
        targetProduct: { "@id": `${url}#software` },
      },
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: s.title,
        description: s.description,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${url}#software` },
        primaryImageOfPage: `${url === `${SITE_URL}/` ? SITE_URL : url}/opengraph-image`,
        breadcrumb: { "@id": `${url}#breadcrumb` },
        inLanguage: "en",
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: breadcrumb.map((b, i) => ({ "@type": "ListItem", position: i + 1, name: b.name, item: b.item })),
      },
      {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: faqs.map(([q, a]) => ({
          "@type": "Question",
          name: q,
          acceptedAnswer: { "@type": "Answer", text: a },
        })),
      },
    ],
  };
}
