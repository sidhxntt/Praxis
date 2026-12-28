"use client";

import { useState } from "react";
import { CopyButton } from "./copy-actions";
import { PasteNext } from "./paste-next";
import { DOCS_MCP_CLIENTS } from "@/lib/site";

/** The agents to choose from, and the chosen one's command or configuration; once copied, the first prompt. */
function ClientCommand({
  tab,
  on,
  off,
  code,
  button,
  paste,
  prompt,
}: {
  tab: string;
  on: string;
  off: string;
  code: string;
  button: string;
  paste: string;
  prompt: string;
}) {
  const [chosen, setChosen] = useState<string>(DOCS_MCP_CLIENTS[0].id);
  const [copied, setCopied] = useState(false);
  const client = DOCS_MCP_CLIENTS.find((item) => item.id === chosen) ?? DOCS_MCP_CLIENTS[0];
  if (copied) return <PasteNext onBack={() => setCopied(false)} className={paste} promptClass={prompt} button={button} />;
  return (
    <>
      <div role="group" aria-label="Your agent" className="flex flex-wrap gap-1">
        {DOCS_MCP_CLIENTS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === client.id}
            onClick={() => setChosen(item.id)}
            className={`cursor-pointer rounded-full font-medium transition ${tab} ${item.id === client.id ? on : off}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <code className={`block max-w-full whitespace-pre-wrap break-all font-mono ${code}`}>{client.text}</code>
      <CopyButton key={client.id} text={client.text} label="Copy" className={button} onCopied={() => setCopied(true)} />
    </>
  );
}

/** The top of the documentation: how a person connects their agent to it. */
export function ConnectPanel() {
  return (
    <section
      aria-labelledby="connect-docs"
      className="not-prose on-brand relative mb-4 overflow-hidden rounded-[26px] bg-brand p-6 text-white md:p-8"
    >
      <div className="grain" aria-hidden="true" />
      <h2 id="connect-docs" className="display relative text-[30px]">
        Connect these docs <em>to your agent.</em>
      </h2>
      <p className="relative mt-3 max-w-[520px] text-[14.5px] leading-[1.5] text-white/90">
        Add the docs MCP server, and your agent searches and reads these pages itself. Read-only, no login.
      </p>
      <div className="relative mt-5 flex flex-col items-start gap-3 rounded-[18px] bg-brand-deep/60 p-4">
        <ClientCommand
          tab="px-3 py-1.5 text-[12.5px]"
          on="bg-white text-[#1d4ed8]"
          off="text-white/80 hover:bg-white/10"
          code="text-[13px] leading-[1.6] text-white"
          button="pill-white !px-4 !py-2 !text-[13px]"
          paste="text-[13.5px] text-white"
          prompt="max-h-52 text-[12.5px]"
        />
      </div>
      <p className="relative mt-4 text-[13.5px] leading-[1.5] text-white/90">
        Without MCP, every page is also plain Markdown: add <code>.md</code> to its address.{" "}
        <a href="/llms.txt" className="font-mono font-medium text-white underline underline-offset-4">
          /llms.txt
        </a>{" "}
        lists them.
      </p>
    </section>
  );
}

/** The same, in the sidebar. */
export function ConnectBanner() {
  return (
    <div className="rounded-2xl bg-surface p-3 shadow-[inset_0_0_0_1px_rgba(var(--line),0.08)]">
      <p className="text-[13px] font-medium text-ink">Docs MCP server</p>
      <p className="mt-1 text-[12px] leading-[1.45] text-ink/60">Let your agent read these docs itself.</p>
      <div className="mt-2.5 flex flex-col gap-2">
        <ClientCommand
          tab="px-2.5 py-1 text-[11.5px]"
          on="bg-brand text-white"
          off="text-ink/60 hover:bg-paper"
          code="rounded-lg bg-paper p-2 text-[11px] leading-[1.5] text-ink/80"
          button="pill-brand w-full !px-4 !py-2 !text-[13px]"
          paste="text-[12px] text-ink"
          prompt="max-h-36 rounded-lg bg-paper p-2 text-[11px]"
        />
      </div>
    </div>
  );
}
