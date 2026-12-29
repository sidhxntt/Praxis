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

/**
 * Copies `text`, or the file at `url`; `onCopied` runs once it is on the clipboard.
 * `subject` says what is copied, for screen readers on a page with several buttons.
 */
export function CopyButton({
  url,
  text,
  label,
  subject,
  className = "",
  onCopied,
}: {
  url?: string;
  text?: string;
  label: string;
  subject?: string;
  className?: string;
  onCopied?: () => void;
}) {
  const [state, setState] = useState<"idle" | "busy" | "copied" | "failed">("idle");
  return (
    <button
      type="button"
      disabled={state === "busy"}
      className={`pill ${className}`}
      onClick={() => {
        setState("busy");
        void (async () => (text === undefined ? copyFile(url!) : navigator.clipboard.writeText(text)))()
          .then(
            () => {
              setState("copied");
              onCopied?.();
            },
            () => setState("failed"),
          )
          .finally(() => window.setTimeout(() => setState("idle"), 2000));
      }}
    >
      <span aria-live="polite">
        {state === "copied" ? "Copied" : state === "busy" ? "Copying…" : state === "failed" ? "Copy failed" : label}
      </span>
      {subject && <span className="sr-only">{subject}</span>}
    </button>
  );
}

const small = "!px-4 !py-2 !text-[13px]";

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
