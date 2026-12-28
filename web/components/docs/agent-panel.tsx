import { CopyButton } from "./copy-actions";

const ADDRESSES = [
  ["/llms.txt", "Index of every page, for an agent that can fetch"],
  ["/llms-use.txt", "Everything about building with Praxis, in one file"],
  ["/llms-full.txt", "Also how Praxis itself works, and the changelog"],
];

/** The top of the documentation: how a person hands it to their agent. */
export function AgentPanel() {
  return (
    <section
      aria-labelledby="agent-docs"
      className="not-prose on-brand relative overflow-hidden rounded-[26px] bg-brand p-6 text-white md:p-8"
    >
      <div className="grain" aria-hidden="true" />
      <h2 id="agent-docs" className="display relative text-[30px]">
        Hand these docs <em>to your agent.</em>
      </h2>
      <p className="relative mt-3 max-w-[520px] text-[14.5px] leading-[1.5] text-white/85">
        Paste them in, or give the agent an address. Every page is also plain Markdown: add <code>.md</code> to its
        address.
      </p>
      <div className="relative mt-5 flex flex-wrap gap-2.5">
        <CopyButton url="/llms-use.txt" label="Copy user docs" className="pill-white" />
        <CopyButton url="/llms-full.txt" label="Copy everything" className="pill-glass" />
      </div>
      <ul className="relative mt-5 space-y-1.5 text-[13.5px] text-white/80">
        {ADDRESSES.map(([path, what]) => (
          <li key={path}>
            <a href={path} className="font-mono font-medium text-white underline underline-offset-4">
              {path}
            </a>{" "}
            {what}
          </li>
        ))}
      </ul>
    </section>
  );
}
