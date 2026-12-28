"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CopyButton } from "./copy-actions";
import { FIRST_PROMPT } from "@/lib/first-prompt";

/** What a copy box shows once its MCP command is copied: the first prompt to paste into the agent. */
export function PasteNext({
  onBack,
  className = "",
  promptClass = "",
  button,
}: {
  onBack: () => void;
  className?: string;
  promptClass?: string;
  button: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // The button that was pressed is gone: keep the keyboard and screen readers here.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={ref} tabIndex={-1} className={`w-full min-w-0 outline-none ${className}`}>
      <p className="font-semibold">Now paste this into your agent</p>
      <pre tabIndex={0} className={`mt-2 overflow-y-auto whitespace-pre-wrap break-words font-mono leading-[1.6] ${promptClass}`}>
        {FIRST_PROMPT}
      </pre>
      <div className="mt-2.5 flex flex-wrap items-center gap-4">
        <CopyButton text={FIRST_PROMPT} label="Copy" className={button} />
        <button type="button" onClick={onBack} className="cursor-pointer font-medium underline underline-offset-4">
          Back
        </button>
      </div>
    </div>
  );
}

/**
 * For a page: wraps the code blocks of one setup. Copying the last one with its
 * own button swaps the box for the first prompt.
 */
export function ThenPaste({ children }: { children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      {/* Hidden, not removed: the code block is still reading its text as it copies. */}
      <div
        hidden={copied}
        onClick={(event) => {
          const pressed = (event.target as Element).closest("figure button");
          const buttons = event.currentTarget.querySelectorAll("figure button");
          if (pressed && pressed === buttons[buttons.length - 1]) setCopied(true);
        }}
      >
        {children}
      </div>
      {copied && (
        <PasteNext
          onBack={() => setCopied(false)}
          className="not-prose my-4 rounded-2xl bg-paper p-4 text-[13.5px] text-ink"
          promptClass="max-h-56 text-[12px] text-ink/85"
          button="pill-brand !px-4 !py-2 !text-[13px]"
        />
      )}
    </>
  );
}
