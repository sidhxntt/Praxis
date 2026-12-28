import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocsBody, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import defaultMdxComponents from "fumadocs-ui/mdx";
import { AgentPanel } from "@/components/docs/agent-panel";
import { PageActions } from "@/components/docs/copy-actions";
import { Mermaid } from "@/components/docs/mermaid";
import { source } from "@/lib/source";

type Props = { params: Promise<{ slug?: string[] }> };

export default async function Page({ params }: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const Body = page.data.body;
  const home = page.slugs.length === 0;

  return (
    <DocsPage toc={page.data.toc}>
      <DocsTitle className="docs-title">{page.data.title}</DocsTitle>
      <PageActions markdownUrl={`/docs/${home ? "index" : page.slugs.join("/")}.md`} />
      {home && <AgentPanel />}
      <DocsBody>
        <Body components={{ ...defaultMdxComponents, Mermaid }} />
      </DocsBody>
    </DocsPage>
  );
}

export const dynamicParams = false;

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const title = page.slugs.length === 0 ? "Documentation" : page.data.title;
  return {
    title,
    description: page.data.description,
    alternates: { canonical: page.url },
    openGraph: { title: `${title} · Praxis`, description: page.data.description, url: page.url, siteName: "Praxis", type: "article" },
  };
}
