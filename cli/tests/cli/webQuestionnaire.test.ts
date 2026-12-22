import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recommendedCapabilities } from "../../src/cli/answers";
import { optionsCatalog } from "../../src/cli/catalog";
import { parseCommand } from "../../src/cli/command";
import { formatHelp } from "../../src/cli/help";
import { prepareConfig } from "../../src/cli/project";
import { asConfigV4 } from "../../src/config/resolver";
import { backendKind, defaultTemplatesRoot, resolveTemplate } from "../../src/config/transition";
import type { PraxisConfigV4 } from "../../src/config/v4";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import * as web from "../../../web/lib/questionnaire";
import { formatWebOptions } from "../../../scripts/export-cli-options.mjs";

/**
 * The website's questionnaire (web/components/questionnaire.tsx) is built
 * from web/lib/cli-options.json through web/lib/questionnaire.ts. These tests
 * keep it from drifting from the CLI: the file must be today's
 * `praxiflow options --json`, every command the questionnaire can produce
 * must be one the CLI accepts with the same choices and without a
 * deprecation notice (in process for every path, and through the built
 * CLI's `--dry-run --json` for a representative set), and every choice it
 * disables must be one the CLI rejects.
 */

const OPTIONS_FILE = path.resolve(__dirname, "../../../web/lib/cli-options.json");
const TEMPLATES = defaultTemplatesRoot();

type Answers = web.Answers;
type Backend = Record<string, any>;

/** Parses the command as the CLI does and prepares its configuration, including the "not available yet" refusals. */
async function prepare(args: string[]): Promise<{ config: PraxisConfigV4; notices: string[]; install: boolean; git: boolean }> {
  expect(args.slice(0, 2)).toEqual(["npx", "praxiflow"]);
  const command = parseCommand(args.slice(2));
  if (command.kind !== "create") throw new Error(`not a create command: ${args.join(" ")}`);
  expect(command.mode).toBe("flags");
  const { config, modules } = await prepareConfig({}, { answers: command.answers, name: command.projectName });
  const record = asConfigV4(config);
  for (const id of modules) resolveTemplate(id, backendKind(record), TEMPLATES);
  return {
    config: record,
    notices: command.notices ?? [],
    install: config.installDependencies ?? true,
    git: config.initializeGit ?? true,
  };
}

async function rejects(args: string[]): Promise<boolean> {
  try {
    await prepare(args);
    return false;
  } catch {
    return true;
  }
}

function list(value: string | string[] | undefined): string[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value];
}

function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]]);
}

/** The project the answers describe must be the one the CLI configures. */
function expectSameChoices(answers: Answers, config: PraxisConfigV4, args: string[]): void {
  const where = args.join(" ");
  const c = config as unknown as Record<string, any>;
  expect(c.shape, where).toBe(answers.type);
  const deployed = new Set<string>([...(c.frontend?.deployment ?? []), ...(c.backend?.deployment ?? [])]);
  expect([...deployed].sort(), where).toEqual([...list(answers.deploy)].sort());

  if (web.hasBackend(answers)) {
    const backend = c.backend as Backend;
    expect(backend.architecture, where).toBe(answers.architecture);
    expect(backend.auth, where).toEqual({
      provider: answers.auth,
      social: list(answers.authOptions).includes("social"),
      fineGrained: list(answers.authOptions).includes("fine-grained"),
    });
    expect(backend.capabilities.requested, where).toEqual(web.requestedCapabilities(answers));
    expect(backend.capabilities.resolved, where).toEqual(web.resolvedCapabilities(answers));
    if (backend.architecture === "server") {
      expect(backend.stack, where).toBe(answers.stack);
      expect(backend.database, where).toBe("postgres");
      expect(backend.infrastructure, where).toEqual({
        kubernetes: answers.infrastructure === "kubernetes",
        terraform: (answers.cloud as string | undefined) ?? null,
      });
    } else {
      expect(backend.platform, where).toBe(answers.platform);
      expect(backend.environments, where).toEqual(list(answers.environments));
    }
  } else {
    expect(c.backend, where).toBeUndefined();
  }

  if (web.hasFrontend(answers)) {
    expect(c.frontend.framework, where).toBe(answers.framework);
    expect(c.frontend.language, where).toBe(answers.language);
    const ui = (answers.ui as string | undefined) ?? "starter";
    expect(c.frontend.ui, where).toEqual(ui === "starter" ? { mode: "starter" } : { mode: "template", style: ui });
  } else {
    expect(c.frontend, where).toBeUndefined();
  }
  expect(c.packageManager, where).toBe(answers.packageManager);
}

interface Walk {
  leaves: Answers[];
  disabled: Array<{ answers: Answers; step: web.Step; choice: web.Choice }>;
}

/** Every completed answer set reachable with the choices `narrow` keeps, plus each disabled choice met on the way. */
function walk(narrow: (step: web.Step, enabled: string[], answers: Answers) => Array<string | string[]>, start: Answers = {}): Walk {
  const result: Walk = { leaves: [], disabled: [] };
  const visit = (answers: Answers) => {
    const next = web.nextStep(answers);
    if (!next) {
      result.leaves.push(answers);
      return;
    }
    for (const choice of next.choices.filter((item) => item.disabled)) result.disabled.push({ answers, step: next, choice });
    const enabled = next.choices.filter((item) => !item.disabled).map((item) => item.value);
    for (const value of narrow(next, enabled, answers)) visit({ ...answers, [next.id]: value });
  };
  visit(start);
  return result;
}

/** The answer the builder starts from: the recommended choice, or the pre-ticked boxes. */
function recommended(step: web.Step): string | string[] {
  if (step.multiple) return step.preselected ?? [];
  const enabled = step.choices.filter((choice) => !choice.disabled);
  return (enabled.find((choice) => choice.isDefault) ?? enabled[0]).value;
}

/** Answers every open question: from `picks` when it names the step, otherwise the recommended answer. */
function complete(picks: Answers, pick: (step: web.Step) => string | string[] = recommended): Answers {
  let answers: Answers = {};
  for (;;) {
    const next = web.nextStep(answers);
    if (!next) return answers;
    answers = { ...answers, [next.id]: picks[next.id] ?? pick(next) };
  }
}

/** The structural walk: every single choice, the edges of each list. Full-stack projects take a narrower frontend (the frontend shape walks all of it). */
const structural = walk((step, enabled, answers) => {
  const fullstack = answers.type === "fullstack";
  if (step.id.startsWith("capabilities:")) return [step.preselected ?? []];
  switch (step.id) {
    case "authOptions":
      return enabled.length ? [[], enabled] : [[]];
    case "environments":
      return [step.locked ?? [], enabled];
    case "ui":
      return fullstack ? ["starter"] : ["starter", enabled[1]];
    case "language":
      return fullstack ? [enabled[0]] : enabled;
    case "deploy":
      return fullstack ? [[], enabled] : [[], ...enabled.map((target) => [target]), enabled];
    case "packageManager":
      return ["npm"];
    case "install":
    case "git":
      return ["yes"];
    default:
      return step.multiple ? subsets(enabled) : enabled;
  }
});

/** The capability walk: per backend and infrastructure, each capability alone, all of them, none and a seeded sample. */
function capabilityPaths(): { leaves: Answers[]; disabled: Walk["disabled"] } {
  const leaves: Answers[] = [];
  const disabled: Walk["disabled"] = [];
  const backends: Answers[] = [
    ...["express", "django", "gin"].flatMap((stack) =>
      ["compose", "kubernetes", "terraform"].map((infrastructure) => ({ type: "backend", architecture: "server", stack, infrastructure, cloud: "aws" }))),
    { type: "backend", architecture: "serverless", platform: "convex" },
    { type: "backend", architecture: "serverless", platform: "supabase" },
  ];
  for (const base of backends) {
    const groups = (answers: Answers) => web.questionnaireSteps(answers).filter((step) => step.id.startsWith("capabilities:"));
    const all = complete(base, (step) => (step.id.startsWith("capabilities:") ? step.choices.filter((c) => !c.disabled).map((c) => c.value) : recommended(step)));
    leaves.push(all, complete(base, (step) => (step.id.startsWith("capabilities:") ? [] : recommended(step))));
    for (const step of groups(all)) {
      for (const choice of step.choices) {
        if (choice.disabled) {
          disabled.push({ answers: base, step, choice });
          continue;
        }
        leaves.push(complete(base, (current) => (current.id.startsWith("capabilities:") ? (current.id === step.id ? [choice.value] : []) : recommended(current))));
      }
    }
  }
  let seed = 11;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let i = 0; i < 150; i += 1) {
    leaves.push(
      complete({}, (step) => {
        const enabled = step.choices.filter((choice) => !choice.disabled).map((choice) => choice.value);
        if (step.multiple) return [...(step.locked ?? []), ...enabled.filter((value) => !step.locked?.includes(value) && random() < 0.3)];
        return enabled[Math.floor(random() * enabled.length)];
      }),
    );
  }
  return { leaves, disabled };
}

describe("website questionnaire", () => {
  it("reads web/lib/cli-options.json, which is exactly `praxiflow options --json`", () => {
    const committed = readFileSync(OPTIONS_FILE, "utf8");
    expect(committed, "web/lib/cli-options.json is stale. Run: npm run build:cli && npm run web:options").toBe(
      formatWebOptions(JSON.parse(JSON.stringify(optionsCatalog()))),
    );
    expect(web.catalog.schemaVersion).toBe(4);
  });

  it("keeps the rules it reads from the catalog's prose in step with the catalog", () => {
    const text = JSON.stringify(optionsCatalog());
    for (const rule of Object.values(web.PROSE_RULES)) expect(text, rule.source).toContain(JSON.stringify(rule.source).slice(1, -1));
  });

  it("offers only flags the CLI documents, including the run options", () => {
    const help = formatHelp();
    for (const flag of ["--no-install", "--no-git", "--dry-run"]) expect(help).toContain(flag);
  });

  it("asks every current question that has a choice to make, and never a deprecated value", () => {
    const asked = new Set<string>();
    for (const answers of [...structural.leaves, ...capabilityPaths().leaves]) {
      for (const step of web.questionnaireSteps(answers)) {
        asked.add(step.id.startsWith("capabilities:") ? "capabilities" : step.id);
        for (const choice of step.choices) {
          const value = web.catalog.questions.find((q) => q.key === step.id)?.values.find((v) => v.value === choice.value);
          expect(value?.deprecated, `${step.id}=${choice.value}`).toBeUndefined();
        }
      }
    }
    for (const question of web.catalog.questions) {
      if (question.deprecated) continue;
      if (question.values.filter((value) => !value.deprecated && value.value !== "none").length < 2) continue;
      expect(asked, question.key).toContain(question.key);
    }
    expect(asked).not.toContain("backend");
    expect(asked).not.toContain("cache");
  });

  it("produces only commands the CLI accepts, with the same choices and no deprecation notice", async () => {
    const leaves = [...structural.leaves, ...capabilityPaths().leaves];
    expect(structural.leaves.length).toBeGreaterThan(500);
    const shapes = new Set(leaves.map((answers) => `${answers.type}/${web.backendKind(answers)}`));
    for (const shape of ["frontend/none", "backend/express", "backend/django", "backend/gin", "backend/convex", "backend/supabase", "fullstack/express", "fullstack/django", "fullstack/gin", "fullstack/convex", "fullstack/supabase"]) {
      expect(shapes, shape).toContain(shape);
    }
    for (const answers of leaves) {
      const args = web.questionnaireCommand(answers);
      for (const flag of ["--backend", "--cache"]) expect(args, args.join(" ")).not.toContain(flag);
      const { config, notices } = await prepare(args);
      expect(notices, args.join(" ")).toEqual([]);
      expectSameChoices(answers, config, args);
    }
  }, 240_000);

  it("disables only choices the CLI rejects, given the same earlier answers", async () => {
    const disabled = [...structural.disabled, ...capabilityPaths().disabled];
    expect(disabled.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    const kinds = new Set<string>();
    for (const { answers, step, choice } of disabled) {
      const key = JSON.stringify([answers.type, web.backendKind(answers), answers.auth, answers.framework, step.id, choice.value]);
      if (seen.has(key)) continue;
      seen.add(key);
      kinds.add(`${step.id.startsWith("capabilities:") ? "capabilities" : step.id}=${choice.value}`);
      const filled = complete({ ...answers, [step.id]: step.multiple ? [choice.value] : choice.value }, (current) =>
        current.id.startsWith("capabilities:") ? [] : recommended(current));
      const args = web.questionnaireCommand(filled);
      expect(await rejects(args), `${args.join(" ")}\n  ${step.id}=${choice.value}: ${choice.disabled}`).toBe(true);
    }
    // The kinds of refusal the CLI has: pending modules, platform refusals and the prose rules.
    for (const kind of ["auth=clerk", "auth=supabase", "authOptions=social", "authOptions=fine-grained", "deploy=docker", "deploy=railway", "framework=vue", "language=javascript", "capabilities=kafka"]) {
      expect(kinds, kind).toContain(kind);
    }
  }, 120_000);

  it("pre-ticks the builder's recommended capabilities, with the Kubernetes ones only once Kubernetes is chosen", () => {
    for (const stack of ["express", "django", "gin"]) {
      expect(web.requestedCapabilities(complete({ type: "backend", architecture: "server", stack, infrastructure: "compose" }))).toEqual(recommendedCapabilities());
      expect(web.requestedCapabilities(complete({ type: "backend", architecture: "server", stack, infrastructure: "kubernetes" }))).toEqual(recommendedCapabilities(["kubernetes"]));
    }
    expect(web.requestedCapabilities(complete({ type: "backend", architecture: "serverless", platform: "convex" }))).toEqual([]);
    // The recommended path is the spec's: server, Express, PostgreSQL, JWT, Compose, npm.
    expect(web.questionnaireCommand(complete({}))).toEqual([
      "npx", "praxiflow", "my-app", "--type", "fullstack", "--architecture", "server", "--stack", "express",
      "--auth", "jwt", "--auth-options", "none", "--capabilities", recommendedCapabilities().join(","),
      "--infrastructure", "compose", "--framework", "next", "--language", "typescript", "--ui", "starter",
      "--deploy", "none", "--package-manager", "npm",
    ]);
  });

  it("names the Kubernetes and Terraform consequences of a selection", () => {
    const server = { type: "backend", architecture: "server", stack: "gin" };
    expect(web.infrastructureNotes(complete({ ...server, infrastructure: "kubernetes" }))[0]).toContain("Kubernetes manifests");
    expect(web.infrastructureNotes(complete({ ...server, infrastructure: "terraform", cloud: "aws" }))[0]).toMatch(/^Terraform provisions .* on AWS/);
    expect(web.infrastructureNotes(complete({ ...server, infrastructure: "compose" }))[0]).toContain("Docker Compose only");
    expect(web.infrastructureNotes(complete({ type: "backend", architecture: "serverless", platform: "supabase" }))[0]).toContain("Supabase hosts");
    expect(web.impliedBy(["high-availability"])).toEqual([{ capability: "kubernetes", by: "high-availability" }]);
    // On a platform, an implied capability it manages itself is left out, as in backend.capabilities.resolved.
    expect(web.resolveCapabilities(["background-jobs"], "convex")).toEqual(["background-jobs"]);
    expect(web.resolveCapabilities(["background-jobs"])).toEqual(["redis-cache", "background-jobs"]);
  });
});

/** Representative commands, run through the built CLI exactly as a person would paste them, with --dry-run --json. */
const REPRESENTATIVE: Array<[name: string, picks: Answers]> = [
  ["the recommended path", {}],
  ["full-stack Django with Next.js, JWT, Kubernetes and three targets", {
    type: "fullstack", architecture: "server", stack: "django", auth: "jwt", authOptions: ["social", "fine-grained"],
    infrastructure: "kubernetes", framework: "next", ui: "alpina", deploy: ["render", "docker", "vercel"],
  }],
  ["full-stack Gin with Vite on Terraform (GCP) and Railway", {
    type: "fullstack", architecture: "server", stack: "gin", auth: "none", authOptions: [], infrastructure: "terraform",
    "capabilities:cloud-reliability": ["disaster-recovery"], cloud: "gcp", framework: "vite", language: "javascript",
    deploy: ["railway", "netlify"], packageManager: "pnpm",
  }],
  ["full-stack Gin with Angular and Docker", {
    type: "fullstack", architecture: "server", stack: "gin", framework: "angular", deploy: ["docker"], packageManager: "bun",
  }],
  ["Django on its own, Render and Terraform (AWS)", {
    type: "backend", architecture: "server", stack: "django", infrastructure: "terraform", cloud: "aws", deploy: ["render"],
  }],
  ["Gin on its own with nothing optional", {
    type: "backend", architecture: "server", stack: "gin", auth: "none", authOptions: [],
    "capabilities:application": [], "capabilities:observability": [], "capabilities:deployment": [], deploy: ["docker"],
  }],
  ["Express with Clerk and Yarn", { type: "backend", architecture: "server", stack: "express", auth: "clerk", deploy: ["railway"], packageManager: "yarn" }],
  ["full-stack Express with Supabase Auth and Vue", { type: "fullstack", architecture: "server", stack: "express", auth: "supabase", framework: "vue", deploy: ["docker", "netlify"] }],
  ["Convex on its own with social sign-in and a preview environment", {
    type: "backend", architecture: "serverless", platform: "convex", auth: "platform", authOptions: ["social", "fine-grained"],
    "capabilities:application": ["background-jobs", "scheduled-jobs", "object-storage"], environments: ["dev", "prod", "preview"], packageManager: "bun",
  }],
  ["full-stack Convex with Clerk and Next.js on Vercel", {
    type: "fullstack", architecture: "serverless", platform: "convex", auth: "clerk", framework: "next", deploy: ["vercel"],
  }],
  ["Supabase on its own with Clerk", { type: "backend", architecture: "serverless", platform: "supabase", auth: "clerk" }],
  ["full-stack Supabase with Astro on Netlify", {
    type: "fullstack", architecture: "serverless", platform: "supabase", auth: "platform", authOptions: ["fine-grained"],
    "capabilities:application": ["email-tasks", "realtime"], "capabilities:observability": ["sentry"], framework: "astro", deploy: ["netlify"],
  }],
  ["a frontend on its own, without install or git", {
    type: "frontend", framework: "vue", language: "javascript", deploy: ["vercel", "docker"], install: "no", git: "no",
  }],
];

describe("website questionnaire against the built CLI", () => {
  let cli: BuiltCli;
  let scratch: string;

  beforeAll(() => {
    cli = buildCli();
    scratch = mkdtempSync(path.join(os.tmpdir(), "praxis-web-questionnaire-"));
  }, 180_000);

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  function dryRun(args: string[]) {
    expect(args.slice(0, 2)).toEqual(["npx", "praxiflow"]);
    const result = spawnSync(process.execPath, [cli.entry, ...args.slice(2), "--dry-run", "--json"], {
      cwd: scratch,
      encoding: "utf8",
      env: { ...process.env, CI: "true", NO_COLOR: "1" },
      timeout: 120_000,
    });
    let json: Record<string, any> | undefined;
    try {
      json = JSON.parse(result.stdout);
    } catch {
      json = undefined;
    }
    return { status: result.status, stderr: result.stderr, json };
  }

  it.each(REPRESENTATIVE)("accepts %s", (_name, picks) => {
    const answers = complete(picks);
    for (const [key, value] of Object.entries(picks)) expect(answers[key], `${key} is not asked on this path`).toEqual(value);
    const args = web.questionnaireCommand(answers);
    const { status, stderr, json } = dryRun(args);
    expect(status, `${args.join(" ")}\n${stderr}\n${JSON.stringify(json?.error)}`).toBe(0);
    expect(json?.ok).toBe(true);
    expect(stderr, args.join(" ")).not.toMatch(/deprecated/i);
    expectSameChoices(answers, json!.config as PraxisConfigV4, args);
  });

  it("rejects what the questionnaire disables, with the reason", () => {
    const cases: Array<[Answers, string, string]> = [
      [{ type: "backend", architecture: "server", stack: "django" }, "auth", "clerk"],
      [{ type: "backend", architecture: "server", stack: "gin" }, "deploy", "railway"],
      [{ type: "fullstack", architecture: "serverless", platform: "supabase" }, "deploy", "docker"],
      [{ type: "fullstack", architecture: "serverless", platform: "convex", auth: "clerk" }, "framework", "vue"],
      [{ type: "backend", architecture: "serverless", platform: "convex" }, "capabilities:application", "kafka"],
      [{ type: "backend", architecture: "server", stack: "express", auth: "clerk" }, "authOptions", "social"],
    ];
    for (const [base, stepId, value] of cases) {
      const steps = web.questionnaireSteps(complete(base));
      const step = steps.find((item) => item.id === stepId)!;
      const choice = step.choices.find((item) => item.value === value)!;
      expect(choice.disabled, `${stepId}=${value}`).toBeTruthy();
      const filled = complete({ ...base, [stepId]: step.multiple ? [value] : value }, (current) =>
        current.id.startsWith("capabilities:") ? [] : recommended(current));
      const args = web.questionnaireCommand(filled);
      const { status, json } = dryRun(args);
      expect(status, args.join(" ")).not.toBe(0);
      expect(json?.ok, args.join(" ")).toBe(false);
    }
  });
});
