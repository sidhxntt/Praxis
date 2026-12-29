import type { Metadata } from "next";
import { alt } from "@/app/opengraph-image";
import { ogSize } from "@/lib/og";
import { notFound } from "next/navigation";
import { DocsBody, DocsPage, DocsTitle } from "fumadocs-ui/layouts/docs/page";
import { ConnectPanel } from "@/components/docs/connect-mcp";
import { PageActions } from "@/components/docs/copy-actions";
import { mdxComponents } from "@/components/docs/mdx";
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
      {home && <ConnectPanel />}
      <DocsBody>
        <Body components={mdxComponents} />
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
    // Setting openGraph drops the site's image, and a catch-all route cannot have an image file of its own.
    openGraph: { title: `${title} · Praxis`, description: page.data.description, url: page.url, siteName: "Praxis", type: "article", images: { url: "/opengraph-image", ...ogSize, alt } },
  };
}
