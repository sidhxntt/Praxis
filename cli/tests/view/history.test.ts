import { appendFile, cp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runVerifyCommand } from "../../src/verify/command";
import type { VerifyStep } from "../../src/verify/types";
import { History, historyEnabled, openHistory, projectId, stateRoot } from "../../src/view/history";
import type { HistoryRun, HistorySnapshot } from "../../src/view/types";
import { cleanupScratch, scratch } from "../lifecycle/helpers";

/** What praxiflow view remembers between runs, in the person's own state folder. */

const counts: Omit<HistorySnapshot, "at"> = { errors: 0, warnings: 0, findings: 0, problems: 0, edited: 0, missingEnv: 0, features: 1, operations: 3 };
const run = (at: Date): HistoryRun => ({ at: at.toISOString(), source: "cli", fast: true, ok: true, durationMs: 5, steps: [], skipped: 0 });

async function project(name = "app"): Promise<string> {
  const root = await scratch("praxis-history-project-");
  await writeFile(path.join(root, "praxis.config.json"), JSON.stringify({ schemaVersion: 4, name, shape: "frontend", frontend: { framework: "vite", language: "typescript" }, packageManager: "npm" }));
  return root;
}
const store = async () => new History(path.join(await scratch("praxis-history-"), "view"), true);

afterAll(cleanupScratch);

describe("view history", () => {
  it("adds a snapshot when a count changes or a day has passed", async () => {
    const history = await store();
    const root = await project();
    await history.recordSnapshot(root, counts, new Date(2026, 0, 5, 9));
    await history.recordSnapshot(root, counts, new Date(2026, 0, 5, 10));
    await history.recordSnapshot(root, { ...counts, findings: 2 }, new Date(2026, 0, 5, 11));
    await history.recordSnapshot(root, { ...counts, findings: 2 }, new Date(2026, 0, 6, 11));
    expect((await history.read(root)).snapshots.map((snapshot) => snapshot.findings)).toEqual([0, 2, 2]);
  });

  it("keeps every line two commands write at once, and skips a damaged one", async () => {
    const history = await store();
    const root = await project();
    await Promise.all(Array.from({ length: 20 }, (_, index) => history.recordRun(root, run(new Date(2026, 0, 1, 0, index)))));
    const [file] = await readdir(history.folder);
    await appendFile(path.join(history.folder, file), '{"type":"verify","at":"2026-01-02T00:00:00.000Z"}\n{"type":"snaps');
    expect((await history.read(root)).runs).toHaveLength(20);
  });

  it("keeps the newest runs once the file is large", async () => {
    const history = await store();
    const root = await project();
    await history.sawProject({ root, name: "app", stack: "Convex" });
    const [file] = await readdir(history.folder);
    const heavy = { ...run(new Date(2026, 0, 1)), steps: Array.from({ length: 40 }, (_, index) => ({ id: `step.${index}`, title: "x".repeat(60), phase: "static", ok: true, durationMs: 1, findings: 0 })) };
    await appendFile(path.join(history.folder, file), Array.from({ length: 400 }, (_, index) => `${JSON.stringify({ type: "verify", ...heavy, at: new Date(2026, 0, 1, 0, index).toISOString() })}\n`).join(""));
    await history.recordRun(root, run(new Date(2026, 5, 1)));
    const { runs } = await history.read(root);
    expect(runs).toHaveLength(300);
    expect(runs.at(-1)?.at).toBe(new Date(2026, 5, 1).toISOString());
    expect(await readdir(history.folder)).toEqual([file]);
    expect((await history.projects())[0]).toMatchObject({ name: "app", stack: "Convex" });
  });

  it("lists the projects that still exist, the latest first", async () => {
    const history = await store();
    const [first, second, gone] = [await project("first"), await project("second"), await project("gone")];
    await history.sawProject({ root: first, name: "first", stack: "Convex" }, new Date(2026, 0, 1));
    await history.sawProject({ root: second, name: "second", stack: null }, new Date(2026, 0, 2));
    await history.sawProject({ root: gone, name: "gone", stack: null }, new Date(2026, 0, 3));
    await history.recordRun(first, run(new Date(2026, 0, 4)));
    await rm(gone, { recursive: true });
    // A copy under another id names a folder that is not its own.
    await cp(path.join(history.folder, `${projectId(first)}.jsonl`), path.join(history.folder, "0123456789abcdef.jsonl"));
    expect((await history.projects()).map(({ name, stack, run: last }) => ({ name, stack, ran: last !== null }))).toEqual([
      { name: "first", stack: "Convex", ran: true },
      { name: "second", stack: null, ran: false },
    ]);
  });

  it("is off with PRAXIS_HISTORY=off and in CI, and PRAXIS_STATE_DIR moves it", async () => {
    expect(historyEnabled({})).toBe(true);
    expect(historyEnabled({ PRAXIS_HISTORY: "off" })).toBe(false);
    expect(historyEnabled({ CI: "true" })).toBe(false);
    expect(historyEnabled({ CI: "false" })).toBe(true);
    const folder = await scratch("praxis-history-");
    expect(stateRoot({ PRAXIS_STATE_DIR: folder })).toBe(folder);
    const off = openHistory({ PRAXIS_STATE_DIR: folder, PRAXIS_HISTORY: "off" });
    await off.recordSnapshot(await project(), counts);
    expect(await readdir(folder)).toEqual([]);
    expect(await off.projects()).toEqual([]);
  });

  it("never fails the command when its folder cannot be written", async () => {
    const file = path.join(await scratch("praxis-history-"), "file");
    await writeFile(file, "");
    const history = new History(path.join(file, "view"), true);
    const root = await project();
    await history.recordSnapshot(root, counts);
    expect(await history.read(root)).toEqual({ snapshots: [], runs: [] });
  });

  it.skipIf(process.platform === "win32")("is readable by its owner only", async () => {
    const history = await store();
    await history.recordSnapshot(await project(), counts);
    const [file] = await readdir(history.folder);
    expect((await stat(history.folder)).mode & 0o077).toBe(0);
    expect((await stat(path.join(history.folder, file))).mode & 0o077).toBe(0);
  });

  it("remembers praxiflow verify, with and without --json, and prints the same", async () => {
    const history = await store();
    const root = await project();
    const steps: VerifyStep[] = [{ id: "static.one", title: "one", phase: "static", run: async () => ({ ok: false, findings: [{ file: "a.ts", line: 1, rule: "x/y", message: "secret text", fix: "mend" }] }) }];
    const verify = async (json: boolean, kept?: History) => {
      const lines: string[] = [];
      const code = await runVerifyCommand({ kind: "verify", fast: true, json, help: false, project: root } as Parameters<typeof runVerifyCommand>[0], {
        write: (text) => lines.push(text), praxisVersion: "9.9.9", steps, now: () => 0, color: false, findExecutable: () => "/bin/true", toolReady: () => ({ ok: true, detail: "" }), history: kept,
      });
      return { code, text: lines.join("\n") };
    };
    for (const json of [true, false]) expect(await verify(json, history)).toEqual(await verify(json));
    const { runs } = await history.read(root);
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ source: "cli", fast: true, ok: false, steps: [{ id: "static.one", findings: 1 }] });
    const [file] = await readdir(history.folder);
    expect(await readFile(path.join(history.folder, file), "utf8")).not.toContain("secret text");
  });
});
