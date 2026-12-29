"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CopyButton } from "./docs/copy-actions";
import { PasteNext } from "./docs/paste-next";
import { AGENT_CONNECTIONS } from "@/lib/connect";

/** One thing to copy. An MCP command or configuration (`mcp`) then gives way to the first prompt. */
function CopyBox({ code, mcp }: { code: string; mcp?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 rounded-2xl bg-paper p-3">
      {copied ? (
        <PasteNext
          onBack={() => setCopied(false)}
          className="text-[13px] text-ink"
          promptClass="max-h-44 text-[12px] text-ink/85"
          button="pill-brand !px-3.5 !py-1.5 !text-[12.5px]"
        />
      ) : (
        <>
          <pre className="whitespace-pre-wrap break-all font-mono text-[12px] leading-[1.6] text-ink/85">{code}</pre>
          <CopyButton
            text={code}
            label="Copy"
            className="pill-brand mt-2.5 !px-3.5 !py-1.5 !text-[12.5px]"
            onCopied={mcp ? () => setCopied(true) : undefined}
          />
        </>
      )}
    </div>
  );
}

/** How to connect Praxis to an agent: one tab per app, each with what to copy. */
export function ConnectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [chosen, setChosen] = useState<string>(AGENT_CONNECTIONS[0].id);
  const agent = AGENT_CONNECTIONS.find((item) => item.id === chosen) ?? AGENT_CONNECTIONS[0];

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="connect-title"
      onClose={onClose}
      // A click on the dimmed page closes it, as Escape does.
      onClick={(event) => event.target === ref.current && ref.current.close()}
      className="m-auto max-h-[min(calc(100dvh-32px),760px)] w-[min(640px,calc(100%-24px))] overflow-hidden rounded-[26px] border-0 bg-surface p-0 text-left font-sans text-ink shadow-[0_40px_120px_-30px_rgba(11,22,48,0.6)] backdrop:bg-[rgba(11,22,48,0.45)] backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[inherit] flex-col">
        <header className="relative shrink-0 overflow-hidden bg-brand px-6 pb-5 pt-6 text-white md:px-8">
          <div className="grain" aria-hidden="true" />
          <h2 id="connect-title" className="relative text-[30px] font-medium leading-none tracking-[-0.045em]">
            Connect Praxis <span className="font-serif text-[36px] font-normal italic text-brand-soft">to your agent.</span>
          </h2>
          <p className="relative mt-3 max-w-[470px] text-[14px] leading-[1.5] text-white/90">
            Add one connector, <b className="font-semibold">praxis</b>. Your agent takes you from an idea to a project: the PRD
            first, then the plan and the command that builds it.
          </p>
          <button
            type="button"
            aria-label="Close"
            onClick={() => ref.current?.close()}
            className="absolute right-4 top-4 grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-white/15 text-[18px] leading-none text-white transition hover:bg-white/25"
          >
            ×
          </button>
        </header>

        <div role="group" aria-label="Your agent" className="flex shrink-0 flex-wrap gap-1 border-b border-ink/10 px-5 py-3 md:px-7">
          {AGENT_CONNECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === agent.id}
              onClick={() => setChosen(item.id)}
              className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${item.id === agent.id ? "bg-brand text-white" : "text-ink/65 hover:bg-paper hover:text-ink"}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 md:px-8">
          <ol className="space-y-4">
            {agent.steps.map((step, index) => (
              <li key={`${agent.id}-${index}`} className="flex gap-3">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper text-[12px] font-semibold text-brand-ink">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] leading-[1.55] text-ink/80">{step.text}</p>
                  {step.code && <CopyBox code={step.code} mcp={step.mcp} />}
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-5 rounded-2xl bg-paper px-4 py-3 text-[13.5px] leading-[1.5] text-ink/80">
            Know the job already? A backend only, a landing page, an API client and more, ready to copy.{" "}
            <Link href="/prompts" className="whitespace-nowrap font-medium text-brand-ink underline underline-offset-4">
              See all prompts
            </Link>
          </p>
          <p className="mt-4 text-[13px] leading-[1.5] text-ink/60">
            Rather run the two servers, praxiflow and praxis-docs, yourself?{" "}
            <Link
              href="/docs/get-started/connect-your-agent#set-up-the-two-servers-yourself"
              className="font-medium text-brand-ink underline underline-offset-4"
            >
              Manual setup
            </Link>
            .
          </p>
          <p className="mt-2 text-[13px] leading-[1.5] text-ink/60">
            More help:{" "}
            <Link href="/docs/get-started/connect-your-agent" className="font-medium text-brand-ink underline underline-offset-4">
              Connect your agent
            </Link>{" "}
            and{" "}
            <Link href="/docs/get-started/first-prompt" className="font-medium text-brand-ink underline underline-offset-4">
              your first prompt
            </Link>
            . You need Node.js 20 or newer.
          </p>
        </div>
      </div>
    </dialog>
  );
}
