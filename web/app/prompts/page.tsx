import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/docs/copy-actions";
import { Footer } from "@/components/footer";
import { SiteNav } from "@/components/navbar";
import { products } from "@/lib/products";
import { STARTER_PROMPTS } from "@/lib/prompts";

const title = "Starter prompts for your coding agent — Praxis";
const description =
  "Ready-made prompts to paste into Claude Code, Codex or any coding agent: start a project from an idea, a backend or a website only, add a landing page or an API client to a project you have, or ask about Praxis.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "/prompts" },
  openGraph: { type: "website", url: "/prompts", siteName: "Praxis", title, description, locale: "en_US" },
  twitter: { card: "summary_large_image", title, description },
};

/** The prompt, with the [words to replace] marked. */
function PromptText({ prompt }: { prompt: string }) {
  return prompt.split(/(\[[^\]]+\])/).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="rounded bg-brand/15 px-1 py-0.5 font-medium text-brand-ink">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

export default function PromptsPage() {
  const c = products.praxis.colors;
  const style = {
    "--brand": c.brand,
    "--brand-soft": c.soft,
    "--brand-ink": c.ink,
    "--brand-deep": c.deep,
    "--paper": c.paper,
  } as CSSProperties;
  const link = "font-medium text-brand-ink underline underline-offset-4";
  return (
    <div className="site min-h-screen bg-paper text-ink" style={style}>
      <SiteNav product="praxis" pinned />
      <main>
        <section aria-labelledby="prompts-title" className="on-brand relative isolate overflow-hidden bg-brand text-white">
          <div className="grain" aria-hidden="true" />
          <div className="mx-auto max-w-[1200px] px-5 pb-16 pt-32 md:px-11 md:pb-20 md:pt-40">
            <h1 id="prompts-title" className="display text-[min(72px,11.5vw)]">
              Copy a prompt, <em>paste it into your agent.</em>
            </h1>
            <p className="mt-6 max-w-[560px] text-[16px] leading-[1.5] text-white/90">
              One for each job. Replace the words in [brackets], then send it. To create or add files, your agent needs a terminal and
              Node.js 20 or newer.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-[1200px] px-5 py-14 md:px-11 md:py-20">
          <ul className="grid gap-5 lg:grid-cols-2">
            {STARTER_PROMPTS.map((item) => (
              <li
                key={item.id}
                id={item.id}
                className="flex min-w-0 scroll-mt-24 flex-col rounded-[24px] bg-surface p-5 shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)] sm:p-7"
              >
                <p className="eyebrow">{item.where}</p>
                <h2 className="mt-4 font-serif text-[34px] italic leading-none text-brand">{item.title}</h2>
                <p className="mb-5 mt-3 text-[15px] leading-[1.5] text-ink/65">{item.description}</p>
                <pre
                  tabIndex={0}
                  role="region"
                  aria-label={`Prompt: ${item.title}`}
                  className="mt-auto h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl bg-paper p-4 font-mono text-[12.5px] leading-[1.65] text-ink/85 focus-visible:outline-2 focus-visible:outline-brand"
                >
                  <PromptText prompt={item.prompt} />
                </pre>
                <CopyButton
                  text={item.prompt}
                  label="Copy prompt"
                  subject={`: ${item.title}`}
                  className="pill-brand mt-4 self-start !px-5 !py-2.5 !text-[14px]"
                />
              </li>
            ))}
          </ul>

          <p className="mt-12 max-w-[640px] text-[15px] leading-[1.6] text-ink/65">
            Already created a project with Praxis? Give your agent{" "}
            <Link href="/docs/get-started/first-prompt" className={link}>
              the first prompt
            </Link>
            . Agent not connected yet? See{" "}
            <Link href="/docs/get-started/connect-your-agent" className={link}>
              Connect your agent
            </Link>
            .
          </p>
        </div>
      </main>
      <Footer product="praxis" />
    </div>
  );
}
