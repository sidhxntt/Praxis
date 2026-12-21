import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { recommendedCapabilities } from "../../src/cli/answers";
import { optionsCatalog } from "../../src/cli/catalog";
import { parseCommand } from "../../src/cli/command";
import { formatHelp } from "../../src/cli/help";
import { prepareConfig } from "../../src/cli/project";
import type { PraxisConfig } from "../../src/config/schema";
import * as web from "../../../web/lib/questionnaire";
import { formatWebOptions, projectForWeb } from "../../../scripts/export-cli-options.mjs";

/**
 * The website's questionnaire (web/components/questionnaire.tsx) is built only
 * from web/lib/cli-options.json through web/lib/questionnaire.ts. These tests
 * keep it from drifting from the CLI: the file must be today's
 * `praxiflow options --json`, every command the questionnaire can produce must
 * be one the CLI accepts with the same choices, and every choice it disables
 * must be one the CLI rejects.
 */

const OPTIONS_FILE = path.resolve(__dirname, "../../../web/lib/cli-options.json");

type Answers = web.Answers;

async function run(args: string[]): Promise<PraxisConfig> {
  expect(args.slice(0, 2)).toEqual(["npx", "praxiflow"]);
  const command = parseCommand(args.slice(2));
  if (command.kind !== "create") throw new Error(`not a create command: ${args.join(" ")}`);
  expect(command.mode).toBe("flags");
  const { config } = await prepareConfig({}, { answers: command.answers, name: command.projectName });
  return config;
}

async function rejects(args: string[]): Promise<boolean> {
  try {
    await run(args);
    return false;
  } catch {
    return true;
  }
}

function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);
}

/** Every completed answer set reachable in the questionnaire, plus each disabled choice met on the way. */
function walk(
  stepsFor: (answers: Answers) => web.Step[],
  narrow: (step: web.Step, enabled: web.Choice[]) => Array<string | string[]>,
): { leaves: Answers[]; disabled: Array<{ answers: Answers; step: web.Step; choice: web.Choice }> } {
  const leaves: Answers[] = [];
  const disabled: Array<{ answers: Answers; step: web.Step; choice: web.Choice }> = [];
  const visit = (answers: Answers) => {
    const next = stepsFor(answers).find((step) => answers[step.id] === undefined);
    if (!next) {
      leaves.push(answers);
      return;
    }
    for (const choice of next.choices.filter((item) => item.disabled)) disabled.push({ answers, step: next, choice });
    const enabled = next.choices.filter((item) => !item.disabled);
    for (const value of narrow(next, enabled)) visit({ ...answers, [next.id]: value });
  };
  visit({});
  return { leaves, disabled };
}

describe("website questionnaire", () => {
  it("reads web/lib/cli-options.json, which is exactly the website's projection of `praxiflow options --json`", () => {
    const committed = readFileSync(OPTIONS_FILE, "utf8");
    expect(
      committed,
      "web/lib/cli-options.json is stale. Run: npm run build:cli && npm run web:options",
    ).toBe(formatWebOptions(JSON.parse(JSON.stringify(optionsCatalog()))));
  });

  it("projects only values the CLI offers today, never a removed one", () => {
    const projected = projectForWeb(JSON.parse(JSON.stringify(optionsCatalog()))) as { questions: Array<{ key: string; values: Array<{ value: string }> }> };
    const values = projected.questions.flatMap((question) => question.values.map((value) => `${question.key}=${value.value}`));
    for (const removed of ["database=mongo", "database=none", "cache=memcached", "auth=self-hosted", "stack=python-django", "stack=go-gin"]) {
      expect(values).not.toContain(removed);
    }
  });

  it("offers only flags the CLI documents, including the run options", () => {
    const help = formatHelp();
    for (const flag of ["--no-install", "--no-git", "--dry-run"]) expect(help).toContain(flag);
  });

  it("produces only Flow commands the CLI accepts, with the same choices, and disables only what the CLI rejects", async () => {
    const { leaves, disabled } = walk(web.flowSteps, (step, enabled) => {
      const values = enabled.map((choice) => choice.value);
      switch (step.id) {
        case "type":
          return values.filter((value) => value !== "pro");
        case "ui":
          return values.slice(0, 2); // the starter and one hero
        case "packageManager":
          return ["npm"];
        case "install":
        case "git":
          return ["yes"];
        default:
          return step.multiple ? subsets(values) : values;
      }
    });
    expect(leaves.length).toBeGreaterThan(1000);

    for (const answers of leaves) {
      const args = web.commandFor("flow", answers);
      const config = (await run(args)) as unknown as Record<string, any>;
      expect(config.projectType, args.join(" ")).toBe(answers.type);
      // The frontend's language; a backend-only project is TypeScript (F1).
      expect(config.language).toBe(answers.language ?? "typescript");
      expect(config.deployment).toEqual(answers.deploy ?? []);
      if (answers.framework) expect(config.frontend.framework).toBe(answers.framework);
      if (answers.auth) {
        // The engine view keeps the 1.x names: jwt is self-hosted, redis-cache is cache redis.
        expect(config.backend).toMatchObject({
          database: "postgres",
          auth: answers.auth === "jwt" ? "self-hosted" : answers.auth,
          cache: answers.cache === "redis-cache" ? "redis" : "none",
        });
      }
    }

    // A disabled choice must be one the CLI refuses, given the same earlier answers.
    const seen = new Set<string>();
    expect(disabled.length).toBeGreaterThan(0);
    for (const { answers, step, choice } of disabled) {
      const key = JSON.stringify([answers.type, answers.language, answers.database, step.id, choice.value]);
      if (seen.has(key)) continue;
      seen.add(key);
      const completed = { ...answers, [step.id]: step.multiple ? [choice.value] : choice.value };
      // Fill the remaining questions with their first enabled values.
      let filled: Answers = completed;
      for (;;) {
        const next = web.flowSteps(filled).find((item) => filled[item.id] === undefined);
        if (!next) break;
        const first = next.choices.find((item) => !item.disabled)?.value ?? next.choices[0].value;
        filled = { ...filled, [next.id]: next.multiple ? [] : first };
      }
      expect(await rejects(web.commandFor("flow", filled)), `${step.id}=${choice.value}: ${choice.disabled}`).toBe(true);
    }
  }, 120_000);

  it("covers every Flow question that has a choice to make", () => {
    const asked = new Set<string>();
    for (const type of ["fullstack", "frontend", "backend"]) {
      for (const step of web.flowSteps({ type, framework: "next" })) asked.add(step.id);
    }
    const projected = projectForWeb(JSON.parse(JSON.stringify(optionsCatalog()))) as { questions: Array<{ key: string; appliesTo: string[]; values: unknown[] }> };
    for (const question of projected.questions) {
      if (question.appliesTo.includes("pro") && question.key !== "type") continue;
      if (question.values.length < 2) continue;
      expect(asked, question.key).toContain(question.key);
    }
  });

  it("asks the Pro capability groups the builder asks and resolves capabilities as the CLI does", async () => {
    const paths: Answers[] = [];
    const complete = (answers: Answers, pick: (step: web.Step) => string | string[]): Answers => {
      let current = answers;
      for (;;) {
        const next = web.proSteps(current).find((step) => current[step.id] === undefined);
        if (!next) return current;
        current = { ...current, [next.id]: pick(next) };
      }
    };
    const defaults = (step: web.Step) => (step.multiple ? step.preselected ?? [] : step.choices[0].value);
    for (const stack of ["python-django", "go-gin"]) {
      paths.push(complete({ stack }, defaults));
      paths.push(complete({ stack }, (step) => (step.multiple ? step.choices.map((choice) => choice.value) : step.choices[0].value)));
      paths.push(complete({ stack }, (step) => (step.multiple ? [] : step.choices[0].value)));
    }
    // Each offered capability on its own, including the reliability groups behind Kubernetes and Terraform.
    const offered = new Set<string>();
    for (const opener of [[], ["kubernetes"], ["terraform"]]) {
      const base = complete({ stack: "go-gin" }, (step) =>
        step.multiple ? step.choices.map((choice) => choice.value).filter((value) => opener.includes(value)) : step.choices[0].value,
      );
      for (const step of web.proSteps(base).filter((item) => item.multiple)) {
        for (const choice of step.choices) {
          offered.add(choice.value);
          paths.push(
            complete({ stack: "python-django" }, (current) => {
              if (!current.multiple) return current.choices[current.choices.length - 1].value;
              const values = current.choices.map((item) => item.value);
              return values.filter((value) => value === choice.value || (opener.includes(value) && current.id !== step.id));
            }),
          );
        }
      }
    }
    // A seeded sample of mixed selections.
    let seed = 7;
    const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 150; i += 1) {
      paths.push(
        complete({}, (step) =>
          step.multiple
            ? step.choices.map((choice) => choice.value).filter(() => random() < 0.3)
            : step.choices[Math.floor(random() * step.choices.length)].value,
        ),
      );
    }

    for (const answers of paths) {
      const args = web.commandFor("pro", answers);
      const config = (await run(args)) as unknown as { pro: { requestedCapabilities: string[]; resolvedCapabilities: string[]; cloud?: string } };
      const requested = web.requestedCapabilities(answers);
      // 2.0: fine-grained permissions choose the built-in JWT accounts (--auth jwt) too.
      const chosen = requested.includes("fine-grained-auth") && !requested.includes("jwt-auth") ? ["jwt-auth", ...requested] : requested;
      expect(config.pro.requestedCapabilities, args.join(" ")).toEqual(chosen);
      expect(config.pro.resolvedCapabilities, args.join(" ")).toEqual(web.resolveCapabilities(requested));
      const asksCloud = web.proSteps(answers).some((step) => step.id === "cloud");
      expect(asksCloud, args.join(" ")).toBe(config.pro.resolvedCapabilities.includes("terraform"));
      expect(config.pro.cloud).toBe(answers.cloud);
    }

    // Accepting the pre-ticked boxes gives what the builder pre-ticks without Kubernetes.
    const accepted = complete({ stack: "python-django" }, defaults);
    expect(web.requestedCapabilities(accepted)).toEqual(recommendedCapabilities());
    // Every capability is offered somewhere, except the two that only Terraform adds.
    const all = (optionsCatalog().questions as Array<{ key: string; values: Array<{ value: string }> }>)
      .find((question) => question.key === "capabilities")!
      .values.map((value) => value.value)
      .filter((value) => value !== "recommended" && value !== "none");
    expect(all.filter((value) => !offered.has(value)).sort()).toEqual(["database-resilience", "edge-protection"]);
  }, 120_000);

  it("names the Kubernetes and Terraform consequences of a Pro selection", () => {
    expect(web.infrastructureNotes(["autoscaling"])[0]).toContain("Kubernetes");
    expect(web.infrastructureNotes(["disaster-recovery"], "aws")[0]).toMatch(/Terraform \(added by Multi-region disaster recovery\).*AWS/);
    expect(web.infrastructureNotes(["redis-cache"])[0]).toContain("Docker Compose only");
    expect(web.impliedBy(["high-availability"])).toEqual([{ capability: "kubernetes", by: "high-availability" }]);
  });
});
