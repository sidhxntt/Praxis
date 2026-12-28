"use client";

import { useState } from "react";

/**
 * Copies a text file of the site to the clipboard. The clipboard takes a
 * promise, so the copy still counts as the click's own where the browser
 * requires that (Safari).
 */
async function copyFile(url: string) {
  const text = fetch(url).then((response) => {
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    return response.text();
  });
  if (typeof ClipboardItem === "undefined") return navigator.clipboard.writeText(await text);
  await navigator.clipboard.write([
    new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) }),
  ]);
}

export function CopyButton({ url, label, className = "" }: { url: string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      disabled={state === "busy"}
      className={`pill ${className}`}
      onClick={() => {
        setState("busy");
        void copyFile(url)
          .then(
            () => setState("copied"),
            () => setState("failed"),
          )
          .finally(() => window.setTimeout(() => setState("idle"), 2000));
      }}
    >
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "busy" ? "Copying…" : state === "failed" ? "Copy failed" : label}
      </span>
    </button>
  );
}

const small = "!px-4 !py-2 !text-[13px]";

/** In the sidebar: the documentation as one paste into any agent. */
export function CopyDocs() {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-[inset_0_0_0_1px_rgba(11,22,48,0.08)]">
      <p className="text-[13px] font-medium text-ink">Give your agent the docs</p>
      <p className="mt-1 text-[12px] leading-[1.45] text-ink/60">Copy them as Markdown and paste into any agent.</p>
      <div className="mt-2.5 flex flex-col gap-1.5">
        <CopyButton url="/llms-use.txt" label="Copy user docs" className={`pill-brand ${small}`} />
        <CopyButton url="/llms-full.txt" label="Copy everything" className={`pill-line ${small}`} />
      </div>
    </div>
  );
}

export function PageActions({ markdownUrl }: { markdownUrl: string }) {
  return (
    <div className="flex flex-wrap gap-2 border-b border-ink/10 pb-5">
      <CopyButton url={markdownUrl} label="Copy page as Markdown" className={`pill-line ${small}`} />
      <a className={`pill pill-line ${small}`} href={markdownUrl}>
        View as Markdown
      </a>
    </div>
  );
}
