import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { formatStepRail, runBuilder, StepRail, terminalIO } from "../../src/workflow/builder";
import { scriptedIO, testContext } from "./builderHarness";
import { stripAnsi } from "../helpers/pty";

describe("the builder's step rail", () => {
  it("numbers each first-time question among the ones that apply, and names the next", async () => {
    const io = scriptedIO();
    const rails: Array<StepRail | undefined> = [];
    const ask = io.ask.bind(io);
    io.ask = async (screen, step, rail) => {
      rails.push(rail);
      return ask(screen, step, rail);
    };
    await runBuilder({ name: "shop" }, testContext(), io, async () => ["(plan)"]);
    const asked = rails.filter((rail): rail is StepRail => rail !== undefined);
    // The name was given, so the first question is the second step; the plan's own question has no rail.
    expect(asked[0]).toMatchObject({ index: 2, title: "What you are building", next: "Architecture" });
    expect(rails.at(-1)).toBeUndefined();
    for (const rail of asked) {
      expect(rail.index).toBeGreaterThan(0);
      expect(rail.index).toBeLessThanOrEqual(rail.total);
    }
    const last = asked.at(-1)!;
    expect(last.index).toBe(last.total);
    expect(last.next).toBeUndefined();
  });

  it("reads as one line, and the terminal prints it above the question", async () => {
    expect(formatStepRail({ index: 3, total: 9, title: "Language and framework", next: "Authentication" }))
      .toBe("Step 3 of 9 · Language and framework · next: Authentication");
    const output = new PassThrough();
    let text = "";
    output.on("data", (chunk) => (text += chunk));
    const io = terminalIO({ output, width: 80 });
    // A confirm answered by a closed input is enough to see what is drawn first.
    const input = new PassThrough() as unknown as NodeJS.ReadStream;
    const pending = terminalIO({ output, input, width: 80 }).ask({ kind: "confirm", message: "Install?", initial: true }, "installDependencies", { index: 1, total: 2, title: "Install dependencies", next: "Git repository" });
    pending.catch(() => undefined);
    expect(stripAnsi(text)).toContain("Step 1 of 2 · Install dependencies · next: Git repository");
    expect(io).toBeDefined();
  });
});
