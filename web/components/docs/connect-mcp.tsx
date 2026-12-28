import { CopyButton } from "./copy-actions";
import { DOCS_MCP_COMMAND } from "@/lib/site";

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
        <code className="break-all font-mono text-[13px] leading-[1.6] text-white">{DOCS_MCP_COMMAND}</code>
        <CopyButton text={DOCS_MCP_COMMAND} label="Copy command" className="pill-white !px-4 !py-2 !text-[13px]" />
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
      <code className="mt-2 block break-all rounded-lg bg-paper p-2 font-mono text-[11px] leading-[1.5] text-ink/80">
        {DOCS_MCP_COMMAND}
      </code>
      <CopyButton text={DOCS_MCP_COMMAND} label="Copy command" className="pill-brand mt-2.5 w-full !px-4 !py-2 !text-[13px]" />
    </div>
  );
}
