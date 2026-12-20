/**
 * Files a framework writes into the project by itself, shipped in the form
 * the framework writes them so the first `next dev` or `next build` leaves the
 * tree clean.
 *
 * NEXT_AGENTS_MD is what next@16.5.2 writes to AGENTS.md in the folder of the
 * Next.js app on the first `next dev` (dist/server/lib/generate-agent-files.js:
 * the agent-rules block, then the agent-upgrade block). `next dev` keeps these
 * blocks current and re-adds them when removed; `next build` does not touch
 * them. When frontend.next moves to another Next.js release, copy the blocks
 * from that release again (tests/agentDocs/frameworks.test.ts checks the
 * version).
 */
export const NEXT_AGENTS_MD_VERSION = "16.5.2";

export const NEXT_AGENTS_MD = `<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in \`node_modules/next/dist/docs/\` (resolved from this file's directory; in monorepos the \`next\` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by \`next dev\` — verify at \`node_modules/next/dist/server/lib/generate-agent-files.js\`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during \`next dev\` or \`next build\` are part of the \`experimental.agentUpgrade\` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
`;

/** Blocks Next.js manages inside AGENTS.md, current and legacy markers. */
const NEXT_MANAGED_BLOCK =
  /<!-- BEGIN:nextjs-agent-([a-z-]+) -->[\s\S]*?<!-- END:nextjs-agent-\1 -->|<!-- NEXT-AGENTS-MD-START -->[\s\S]*?<!-- NEXT-AGENTS-MD-END -->/g;

/** The Next.js-managed blocks of an AGENTS.md, in file order. */
export function nextManagedBlocks(contents: string): string[] {
  return [...contents.matchAll(NEXT_MANAGED_BLOCK)].map((match) => match[0]);
}

/** AGENTS.md without the blocks Next.js manages, with blank-line runs collapsed. */
export function withoutNextManagedBlocks(contents: string): string {
  return contents
    .replace(/\r\n/g, "\n")
    .replace(NEXT_MANAGED_BLOCK, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Appends blocks the way `next dev` upserts a new block into an existing
 * AGENTS.md: a blank line, the block, a newline.
 */
export function appendNextManagedBlocks(contents: string, blocks: string[]): string {
  let result = contents;
  for (const block of blocks) {
    const separator = result.length === 0 || result.endsWith("\n") ? "\n" : "\n\n";
    result = result.length === 0 ? `${block}\n` : `${result}${separator}${block}\n`;
  }
  return result;
}
