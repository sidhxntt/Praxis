import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { BuilderContext, runBuilder } from "../../src/workflow/builder";
import { ask, initialFrame, renderFixed, renderSection, renderWarning, Screen, submittedFrame } from "../../src/workflow/prompts";
import { renderScreen } from "../helpers/screen";
import { futureContext, LogEntry, Reply, scriptedIO, testContext } from "./builderHarness";

/*
 * Snapshot tests of every builder screen at a terminal (spec 11.4). Each
 * scenario runs the builder with scripted answers and is written out as the
 * terminal shows it: every question as first drawn (options, hints, the
 * recommended option, disabled options with their reasons), then as
 * answered, with the notes, fixed steps and the plan in between. The
 * builder only runs at a terminal; without one the CLI prints the usage
 * (snapshotted in tests/cli/createOutput.test.ts).
 */

const WIDTH = 80;
const plan = async () => ["(the plan: see plan.test.ts)"];

function frame(text: string): string {
  return renderScreen(text).replace(/\n+$/, "");
}

/** The run as a terminal shows it, one frame after another. */
function transcript(log: readonly LogEntry[]): string {
  const frames: string[] = [];
  for (const entry of log) {
    switch (entry.type) {
      case "ask":
        frames.push(`[${entry.step}: as drawn]\n${frame(initialFrame(entry.screen, WIDTH))}`);
        frames.push(`[${entry.step}: answered]\n${frame(submittedFrame(entry.screen, entry.answer, WIDTH))}`);
        break;
      case "warn":
        frames.push(`[note]\n${frame(renderWarning(entry.message, WIDTH))}`);
        break;
      case "fixed":
        frames.push(`[fixed]\n${frame(renderFixed(entry.title, entry.value))}`);
        break;
      case "show":
        frames.push(`[${entry.title}]\n${frame(renderSection(entry.title, entry.lines))}`);
        break;
    }
  }
  return `\n${frames.join("\n\n")}\n`;
}

async function scenario(initial: { name?: string }, replies: Reply[], context: BuilderContext): Promise<string> {
  const io = scriptedIO(replies);
  await runBuilder(initial, context, io, plan);
  return transcript(io.log);
}

describe("builder screens at a terminal", () => {
  it("the recommended path: full-stack Express, with install and Git asked", async () => {
    expect(await scenario(
      {},
      [["name", "shop"]],
      testContext({ run: { installDependencies: true, initializeGit: true }, hasTool: (tool) => tool !== "bun" }),
    )).toMatchSnapshot();
  });

  it("a Django backend with Terraform, a name asked again, and the cloud question", async () => {
    expect(await scenario(
      { name: "Orders_API" },
      [
        ["shape", "backend"],
        ["stack", "django"],
        ["name", "orders-api"],
        ["authOptions", ["social", "fine-grained"]],
        ["capabilities", ["redis-cache", "background-jobs", "sentry"]],
        ["infrastructure", "terraform"],
        ["cloud", "azure"],
      ],
      testContext(),
    )).toMatchSnapshot();
  });

  it("back navigation from the plan: Express to Gin asks the deploy targets again", async () => {
    expect(await scenario(
      { name: "api" },
      [["shape", "backend"], ["action", "change:stack"], ["stack", "gin"]],
      testContext(),
    )).toMatchSnapshot();
  });

  it("full-stack Express without Docker: the frontend's Docker is disabled with the reason", async () => {
    expect(await scenario(
      { name: "shop" },
      [["backendDeploy", ["railway"]], ["frontendDeploy", ["vercel"]]],
      testContext(),
    )).toMatchSnapshot();
  });

  it("a frontend: Angular rules out JavaScript; a hero for Vite", async () => {
    expect(await scenario(
      { name: "site" },
      [
        ["shape", "frontend"],
        ["framework", "angular"],
        ["action", "change:framework"],
        ["framework", "vite"],
        ["design", "template"],
        ["frontendDeploy", ["vercel", "docker"]],
        ["packageManager", "pnpm"],
      ],
      testContext({ chooseUiStyle: async () => "nocturne" }),
    )).toMatchSnapshot();
  });

  it("the serverless path (once the platforms ship): refusals, locked environments", async () => {
    expect(await scenario(
      { name: "notes" },
      [
        ["architecture", "serverless"],
        ["platform", "convex"],
        ["auth", "clerk"],
        ["capabilities", ["background-jobs", "realtime"]],
        ["environments", ["dev", "prod", "preview"]],
      ],
      futureContext(),
    )).toMatchSnapshot();
  });

  it("Clerk on Supabase: social sign-in, fine-grained permissions, the capabilities and frameworks it refuses", async () => {
    expect(await scenario(
      { name: "notes" },
      [
        ["architecture", "serverless"],
        ["platform", "supabase"],
        ["auth", "clerk"],
        ["capabilities", ["sentry"]],
      ],
      testContext(),
    )).toMatchSnapshot();
  });
});

/* ---------------------------------------------------------------------------
 * The prompts themselves, driven with keys through streams
 * ------------------------------------------------------------------------- */

const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

async function drive(screen: Screen, keys: string[]): Promise<{ first: string; last: string; answer: unknown }> {
  const input = new PassThrough();
  const output = new PassThrough();
  let raw = "";
  output.on("data", (chunk) => {
    raw += String(chunk);
  });
  // Settled at once, so a cancel during the keys is not an unhandled rejection.
  const answer = ask(screen, { input, output, width: WIDTH }).then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await tick();
  const first = renderScreen(raw);
  for (const key of keys) {
    input.write(key);
    await tick();
  }
  const settled = await answer;
  if ("error" in settled) throw settled.error;
  return { first, last: renderScreen(raw), answer: settled.value };
}

const DOWN = "\x1b[B";
const UP = "\x1b[A";

describe("the prompts", () => {
  const select: Screen = {
    kind: "select",
    message: "Language and framework",
    initial: "express",
    choices: [
      { value: "express", label: "TypeScript + Express", hint: "The reference layout.", recommended: true },
      { value: "django", label: "Python + Django/DRF", disabled: "Not available yet: later." },
      { value: "gin", label: "Go + Gin", hint: "Small, fast images." },
    ],
  };

  it("a select draws as initialFrame and skips disabled options", async () => {
    const run = await drive(select, [DOWN, "\r"]);
    expect(run.first.trim()).toBe(frame(initialFrame(select, WIDTH)).trim());
    expect(run.answer).toBe("gin");
    // Up from the first enabled option wraps to the last, past the disabled one.
    expect((await drive(select, [UP, UP, "\r"])).answer).toBe("express");
  });

  it("an inline hint is cut to its row, so a long answer never wraps the menu", () => {
    const plan: Screen = {
      kind: "select",
      message: "Create this project?",
      inline: true,
      initial: "create",
      choices: [
        { value: "create", label: "Yes, create it", recommended: true },
        {
          value: "change:capabilities",
          label: "Change: Capabilities",
          hint: "Redis caching, Background jobs, Sentry error monitoring, Prometheus metrics, OpenTelemetry tracing",
        },
        { value: "cancel", label: "No, stop here", hint: "nothing is written" },
      ],
    };
    const rows = frame(initialFrame(plan, WIDTH)).split("\n");
    for (const row of rows) expect(row.length, row).toBeLessThanOrEqual(WIDTH);
    expect(rows.find((row) => row.includes("Change: Capabilities"))).toMatch(/Redis caching, Background jobs, .*…$/);
    expect(rows.find((row) => row.includes("No, stop here"))).toMatch(/nothing is written$/);
  });

  it("a checklist keeps locked entries, toggles with space and cannot tick a disabled option", async () => {
    const checklist: Screen = {
      kind: "checklist",
      message: "Environments",
      initial: [],
      choices: [
        { value: "dev", label: "Development", locked: true },
        { value: "staging", label: "Staging", disabled: "Not offered." },
        { value: "preview", label: "Preview" },
        { value: "qa", label: "QA" },
      ],
    };
    const run = await drive(checklist, [" ", DOWN, " ", UP, " ", "\r"]);
    expect(run.first.trim()).toBe(frame(initialFrame(checklist, WIDTH)).trim());
    expect(run.answer).toEqual(["dev", "qa"]);
    expect(run.last).toContain("Development, QA");
  });

  it("a checklist where nothing can be chosen submits the locked entries", async () => {
    const run = await drive(
      { kind: "checklist", message: "Backend deploy targets", initial: ["docker"], choices: [{ value: "docker", label: "Docker", disabled: "Not yet." }] },
      [" ", "\r"],
    );
    expect(run.answer).toEqual([]);
  });

  it("text validates where it is typed; confirm answers yes or no", async () => {
    const text: Screen = { kind: "text", message: "Project name", placeholder: "my-app", validate: (value) => (value ? undefined : "Project name is required") };
    const typed = await drive(text, ["\r", "a", "p", "p", "\r"]);
    expect(typed.answer).toBe("app");
    expect(await drive({ kind: "confirm", message: "Initialize a Git repository?", initial: true }, [DOWN, "\r"]))
      .toMatchObject({ answer: false });
  });

  it("Ctrl-C cancels", async () => {
    await expect(drive(select, ["\x03"])).rejects.toThrow("Operation cancelled");
  });
});
