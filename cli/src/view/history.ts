import { createHash, randomBytes } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { CONFIG_FILE } from "../lifecycle/project";
import type { VerifyRun } from "../verify/runner";
import type { HistoryRun, HistorySnapshot, KnownProject, ProjectHistory } from "./types";

/**
 * What `praxiflow view` remembers between runs: how many findings a project
 * had and how each verify run went. It lives in the person's own state folder,
 * never in the project, and leaves this computer only if they send it.
 *
 * One append-only file per project, one JSON document per line, so two
 * commands that finish at once cannot damage each other's line. Only counts,
 * step names and durations are kept: no finding text, no source and no
 * environment variable.
 *
 * Nothing here may fail the command that calls it: a folder that cannot be
 * written means no history, not an error.
 */

const SNAPSHOT_COUNTS = {
  errors: z.number(),
  warnings: z.number(),
  findings: z.number(),
  problems: z.number(),
  edited: z.number().nullable(),
  missingEnv: z.number(),
  features: z.number(),
  operations: z.number(),
};

const snapshotSchema = z.object({ at: z.string(), ...SNAPSHOT_COUNTS }) satisfies z.ZodType<HistorySnapshot>;
const stepSchema = z.object({
  id: z.string(),
  title: z.string(),
  phase: z.string(),
  ok: z.boolean(),
  durationMs: z.number(),
  findings: z.number(),
});
const runSchema = z.object({
  at: z.string(),
  source: z.enum(["view", "cli", "mcp"]),
  fast: z.boolean(),
  ok: z.boolean(),
  durationMs: z.number(),
  steps: z.array(stepSchema),
  skipped: z.number(),
}) satisfies z.ZodType<HistoryRun>;
const lineSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("project"), at: z.string(), root: z.string(), name: z.string(), stack: z.string().nullable() }),
  snapshotSchema.extend({ type: z.literal("snapshot") }),
  runSchema.extend({ type: z.literal("verify") }),
]);

type Line = z.infer<typeof lineSchema>;

/** A file is rewritten with the newest lines only once it passes this size. */
const TRIM_BYTES = 1024 * 1024;
const KEEP_SNAPSHOTS = 1000;
const KEEP_RUNS = 300;

const ID = /^[0-9a-f]{16}$/;

/** Where Praxis keeps state between runs. PRAXIS_STATE_DIR replaces it. */
export function stateRoot(env: NodeJS.ProcessEnv = process.env): string {
  return env.PRAXIS_STATE_DIR
    ?? (process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support", "praxis")
      : process.platform === "win32"
        ? path.join(env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "praxis", "State")
        : path.join(env.XDG_STATE_HOME ?? path.join(os.homedir(), ".local", "state"), "praxis"));
}

/** Off with PRAXIS_HISTORY=off, and in CI, where nobody opens the dashboard. */
export function historyEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (/^(?:off|0|false|no)$/i.test(env.PRAXIS_HISTORY ?? "")) return false;
  return !env.CI || /^(?:0|false)$/i.test(env.CI);
}

/** A project's id: a digest of its folder, so the address bar and file names do not carry the path. */
export function projectId(root: string): string {
  let real = path.resolve(root);
  try {
    real = realpathSync(real);
  } catch {
    // A folder that is gone keeps the id of the path it had.
  }
  return createHash("sha256").update(real).digest("hex").slice(0, 16);
}

export class History {
  constructor(readonly folder: string, readonly enabled: boolean) {}

  /** Notes that a project exists, for the list of projects. One line a day is enough. */
  async sawProject(project: { root: string; name: string; stack: string | null }, now = new Date()): Promise<void> {
    const last = lastProject(await this.lines(projectId(project.root)));
    if (last && sameDay(last.at, now) && last.name === project.name && last.root === project.root
      && (last.stack === project.stack || project.stack === null)) return;
    await this.append(project.root, {
      type: "project",
      at: now.toISOString(),
      root: project.root,
      name: project.name,
      // verify does not know the display name; it keeps the one view recorded.
      stack: project.stack ?? last?.stack ?? null,
    });
  }

  /** Records the counts, unless they are what the last snapshot of the same day says. */
  async recordSnapshot(root: string, counts: Omit<HistorySnapshot, "at">, now = new Date()): Promise<void> {
    const last = (await this.read(root)).snapshots.at(-1);
    if (last && sameDay(last.at, now)) {
      const same = (Object.keys(SNAPSHOT_COUNTS) as Array<keyof typeof SNAPSHOT_COUNTS>).every((key) => last[key] === counts[key]);
      if (same) return;
    }
    await this.append(root, { type: "snapshot", at: now.toISOString(), ...counts });
  }

  async recordRun(root: string, run: HistoryRun): Promise<void> {
    await this.append(root, { type: "verify", ...run });
  }

  /** Everything remembered about one project, oldest first. */
  async read(root: string): Promise<ProjectHistory> {
    return split(await this.lines(projectId(root)));
  }

  /** Every project view or verify ran in that still exists, the latest first. */
  async projects(): Promise<KnownProject[]> {
    if (!this.enabled) return [];
    let names: string[];
    try {
      names = await readdir(this.folder);
    } catch {
      return [];
    }
    const ids = names.filter((name) => name.endsWith(".jsonl")).map((name) => name.slice(0, -".jsonl".length)).filter((id) => ID.test(id));
    const known = await Promise.all(ids.map(async (id): Promise<KnownProject | null> => {
      const lines = await this.lines(id);
      const project = lastProject(lines);
      // The id must be the folder's own: a file somebody renamed or copied names nothing.
      if (!project || projectId(project.root) !== id || !existsSync(path.join(project.root, CONFIG_FILE))) return null;
      const { snapshots, runs } = split(lines);
      return {
        id,
        root: project.root,
        name: project.name,
        stack: project.stack,
        lastSeen: lines.reduce((latest, line) => (line.at > latest ? line.at : latest), project.at),
        snapshot: snapshots.at(-1) ?? null,
        run: runs.at(-1) ?? null,
      };
    }));
    return known.filter((project) => project !== null).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen) || a.name.localeCompare(b.name));
  }

  private file(id: string): string {
    return path.join(this.folder, `${id}.jsonl`);
  }

  private async lines(id: string): Promise<Line[]> {
    if (!this.enabled) return [];
    let text: string;
    try {
      text = await readFile(this.file(id), "utf8");
    } catch {
      return [];
    }
    return text.split("\n").flatMap((line) => {
      const parsed = parseLine(line);
      return parsed ? [parsed] : [];
    });
  }

  private async append(root: string, line: Line): Promise<void> {
    if (!this.enabled) return;
    const file = this.file(projectId(root));
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 });
      await appendFile(file, `${JSON.stringify(line)}\n`, { mode: 0o600 });
      if ((await stat(file)).size > TRIM_BYTES) await this.trim(projectId(root));
    } catch {
      // No history is better than a failed command.
    }
  }

  private async trim(id: string): Promise<void> {
    const lines = await this.lines(id);
    const keep = new Set<Line>([
      ...lines.filter((line) => line.type === "project").slice(-1),
      ...lines.filter((line) => line.type === "snapshot").slice(-KEEP_SNAPSHOTS),
      ...lines.filter((line) => line.type === "verify").slice(-KEEP_RUNS),
    ]);
    const next = `${this.file(id)}.${randomBytes(6).toString("hex")}.tmp`;
    try {
      await writeFile(next, lines.filter((line) => keep.has(line)).map((line) => `${JSON.stringify(line)}\n`).join(""), { mode: 0o600 });
      await rename(next, this.file(id));
    } finally {
      await rm(next, { force: true });
    }
  }
}

export function openHistory(env: NodeJS.ProcessEnv = process.env): History {
  return new History(path.join(stateRoot(env), "view"), historyEnabled(env));
}

/** Records a finished verify run, whichever command ran it. */
export async function recordVerifyRun(
  history: History,
  run: VerifyRun,
  about: { source: HistoryRun["source"]; startedAt: Date; durationMs: number },
): Promise<void> {
  if (!history.enabled) return;
  const { root, name } = run.project;
  await history.sawProject({ root, name, stack: null }, about.startedAt);
  await history.recordRun(root, {
    at: about.startedAt.toISOString(),
    source: about.source,
    fast: run.fast,
    ok: run.report.ok,
    durationMs: Math.round(about.durationMs),
    steps: run.report.steps.map((step) => ({
      id: step.id,
      title: run.steps.get(step.id)?.title ?? step.id,
      phase: run.steps.get(step.id)?.phase ?? "static",
      ok: step.ok,
      durationMs: Math.round(step.durationMs),
      findings: step.ok ? 0 : step.findings.length,
    })),
    skipped: run.skipped.length,
  });
}

function lastProject(lines: Line[]): Extract<Line, { type: "project" }> | undefined {
  return lines.filter((line) => line.type === "project").at(-1);
}

function parseLine(line: string): Line | null {
  if (!line) return null;
  try {
    const parsed = lineSchema.safeParse(JSON.parse(line));
    return parsed.success && !Number.isNaN(Date.parse(parsed.data.at)) ? parsed.data : null;
  } catch {
    return null;
  }
}

function split(lines: Line[]): ProjectHistory {
  const snapshots: HistorySnapshot[] = [];
  const runs: HistoryRun[] = [];
  for (const line of lines) {
    if (line.type === "project") continue;
    const { type, ...rest } = line;
    if (type === "snapshot") snapshots.push(rest as HistorySnapshot);
    else runs.push(rest as HistoryRun);
  }
  const byTime = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);
  return { snapshots: snapshots.sort(byTime), runs: runs.sort(byTime) };
}

/** The same calendar day where the person is. */
function sameDay(at: string, now: Date): boolean {
  return new Date(at).toDateString() === now.toDateString();
}
