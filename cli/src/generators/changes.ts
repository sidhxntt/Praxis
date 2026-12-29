import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { GeneratorChange, GeneratorError } from "./types";

/**
 * The files a generator run changes, kept in memory until every check has
 * passed. Nothing touches the disk before `apply`, and `apply` writes each
 * file beside its target first, then renames them all into place, restoring
 * the originals if a rename fails.
 */
export class ChangeSet {
  private readonly files = new Map<string, { before: string | undefined; after: string }>();

  /** `rendered` adapts what the generators write to the project (its API prefix); what the project has is never passed through it. */
  constructor(readonly root: string, readonly rendered: (text: string) => string = (text) => text) {}

  /** Project-root-relative POSIX path to an absolute one. */
  absolute(file: string): string {
    return path.join(this.root, ...file.split("/"));
  }

  /** The file's current text: what this run already changed it to, or what is on disk, or undefined. */
  async read(file: string): Promise<string | undefined> {
    const pending = this.files.get(file);
    if (pending) return pending.after;
    return readText(this.absolute(file));
  }

  /** Like read, but the file must exist; a missing file is a conflict (nothing to wire into). */
  async require(file: string, why: string): Promise<string> {
    const text = await this.read(file);
    if (text === undefined) throw new GeneratorError("missing_anchor", `${file} is missing; ${why}. Nothing was written.`);
    return text;
  }

  /** A new file. Refuses (exit code 4) when it exists already: generators never overwrite. */
  async create(file: string, contents: string): Promise<void> {
    if (this.files.has(file) || (await readText(this.absolute(file))) !== undefined) {
      throw new GeneratorError("conflict", `${file} already exists, and generators never overwrite a file. Nothing was written.`);
    }
    this.files.set(file, { before: undefined, after: this.rendered(contents) });
  }

  /** A changed file (read it with `read` first). */
  async update(file: string, contents: string): Promise<void> {
    const pending = this.files.get(file);
    if (pending) {
      pending.after = contents;
      return;
    }
    const before = await readText(this.absolute(file));
    this.files.set(file, { before, after: contents });
  }

  /** Every file this run writes or changes, with its new contents (project paths). */
  pending(): Record<string, string> {
    return Object.fromEntries([...this.files.entries()].map(([file, { after }]) => [file, after]));
  }

  changes(): GeneratorChange[] {
    return [...this.files.entries()]
      .filter(([, file]) => file.before !== file.after)
      .map(([file, { before }]) => ({ path: file, action: before === undefined ? "create" as const : "update" as const }))
      .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  }

  async apply(): Promise<void> {
    const entries = [...this.files.entries()].filter(([, file]) => file.before !== file.after);
    const staged: Array<{ target: string; temporary: string; before: string | undefined }> = [];
    try {
      for (const [file, { before, after }] of entries) {
        const target = this.absolute(file);
        await mkdir(path.dirname(target), { recursive: true });
        const temporary = `${target}.praxis-${process.pid}.tmp`;
        await writeFile(temporary, after);
        staged.push({ target, temporary, before });
      }
    } catch (error) {
      await Promise.all(staged.map((item) => rm(item.temporary, { force: true })));
      throw error;
    }
    const done: typeof staged = [];
    try {
      for (const item of staged) {
        await rename(item.temporary, item.target);
        done.push(item);
      }
    } catch (error) {
      for (const item of done.reverse()) {
        if (item.before === undefined) await rm(item.target, { force: true });
        else await writeFile(item.target, item.before);
      }
      await Promise.all(staged.filter((item) => !done.includes(item)).map((item) => rm(item.temporary, { force: true })));
      throw error;
    }
  }
}

async function readText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

/**
 * Inserts `text` on its own lines right before the one line whose content
 * is the anchor comment (`// @praxis:routes`, `# @praxis:openapi-paths`),
 * so the anchor stays below everything inserted at it, in generation order.
 * A missing or repeated anchor is a conflict (exit code 4).
 */
export function insertAtAnchor(contents: string, anchor: string, text: string, file: string): string {
  const crlf = contents.includes("\r\n");
  const lines = (crlf ? contents.replace(/\r\n/g, "\n") : contents).split("\n");
  const marker = `@praxis:${anchor}`;
  const matches = lines
    .map((line, index) => ({ line: line.trim(), index }))
    .filter(({ line }) => line === `// ${marker}` || line === `# ${marker}`);
  if (matches.length !== 1) {
    throw new GeneratorError(
      "missing_anchor",
      matches.length === 0
        ? `${file} has no ${marker} anchor, so the generator cannot wire into it. Restore the line "${marker}" (as a comment where the generated code goes), then run the generator again. Nothing was written.`
        : `${file} has the ${marker} anchor ${matches.length} times; keep exactly one. Nothing was written.`,
    );
  }
  const insertion = text.split("\n");
  lines.splice(matches[0].index, 0, ...insertion);
  const joined = lines.join("\n");
  return crlf ? joined.replace(/\n/g, "\r\n") : joined;
}

/** Whether the file has the anchor exactly once. */
export function hasAnchor(contents: string, anchor: string): boolean {
  const marker = `@praxis:${anchor}`;
  return contents.split(/\r?\n/).filter((line) => line.trim() === `// ${marker}` || line.trim() === `# ${marker}`).length === 1;
}
