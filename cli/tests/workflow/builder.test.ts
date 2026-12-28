import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { answersToRecord } from "../../src/workflow/answers";
import { actionScreen, BuilderDeclinedError, runBuilder, STEPS } from "../../src/workflow/builder";
import { normalizeConfig } from "../../src/config/normalize";
import { PraxisConfig } from "../../src/config/schema";
import { planProject } from "../../src/cli/project";
import { planModel, renderPlan } from "../../src/workflow/plan";
import { futureContext, scriptedIO, testContext } from "./builderHarness";
import { CONSTRAINTS } from "../../src/cli/catalog";
import { EXIT_CODES, exitCodeFor } from "../../src/cli/exitCodes";
import { REQUESTABLE_CAPABILITIES } from "../../src/config/capabilities";
import { FRONTEND_FRAMEWORKS_V4 } from "../../src/config/v4";
import { supportsUiTemplate, supportsUiTemplates, UI_STYLES, unsupportedUiTemplateMessage } from "../../src/ui/catalog";

const planner = async () => ["(plan)"];

/** The version 4 record the builder's answers produce, as praxis.config.json records it. */
function recordOf(answers: Parameters<typeof answersToRecord>[0]) {
  return normalizeConfig(answersToRecord(answers)).config;
}

describe("the builder state machine", () => {
  it("Enter through every question gives the recommended project", async () => {
    const io = scriptedIO();
    const { answers } = await runBuilder({ name: "shop" }, testContext(), io, planner);
    expect(io.events).toEqual([
      'ask shape -> "fullstack"',
      'ask architecture -> "server"',
      'ask stack -> "express"',
      "fixed Database: PostgreSQL (the only server database)",
      'ask auth -> "jwt"',
      "ask authOptions -> []",
      // The recommended capabilities Express supports in this build.
      'ask capabilities -> ["redis-cache","background-jobs","sentry","prometheus","opentelemetry","nginx"]',
      'ask infrastructure -> "compose"',
      'ask backendDeploy -> ["docker"]',
      'ask framework -> "next"',
      'ask language -> "typescript"',
      'ask design -> "starter"',
      'ask frontendDeploy -> ["docker"]',
      'ask packageManager -> "npm"',
      "show Plan",
      'ask action -> "create"',
    ]);
    expect(recordOf(answers)).toEqual({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: {
        architecture: "server",
        stack: "express",
        database: "postgres",
        auth: { provider: "jwt", social: false, fineGrained: false },
        capabilities: { requested: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"], resolved: ["jwt-auth", "redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"] },
        infrastructure: { kubernetes: false, terraform: null },
        deployment: ["docker"],
      },
      frontend: {
        framework: "next",
        language: "typescript",
        styling: "tailwind-shadcn",
        ui: { mode: "starter" },
        deployment: ["docker"],
      },
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
    });
  });

  it("asks install and Git only when no flag decided them, and Git not inside a repository", async () => {
    const io = scriptedIO([["install", false]]);
    await runBuilder(
      { name: "shop" },
      testContext({ run: { installDependencies: true, initializeGit: true } }),
      io,
      planner,
    );
    const install = io.screens.find((item) => item.step === "install")!.screen;
    expect(install).toMatchObject({ kind: "confirm", message: "Install dependencies? (npm install)", initial: true });
    expect(io.events).toContain('ask git -> true');

    const inside = scriptedIO();
    const { config } = await runBuilder(
      { name: "shop" },
      testContext({ run: { installDependencies: false, initializeGit: true }, insideRepository: true }),
      inside,
      planner,
    );
    expect(inside.events.some((event) => event.startsWith("ask git"))).toBe(false);
    // The generator skips git init inside a repository with a notice.
    expect(config.initializeGit).toBe(true);
  });

  it("shows unavailable configurations disabled, with the reason, instead of offering them", async () => {
    const io = scriptedIO([["shape", "fullstack"]]);
    await runBuilder({ name: "shop" }, testContext(), io, planner);
    const screen = (step: string) => io.screens.find((item) => item.step === step)!.screen;
    const architecture = screen("architecture");
    // Convex and Supabase compose full-stack projects in this build, so serverless is offered.
    expect(architecture.kind === "select" && architecture.choices[1]).toMatchObject({ value: "serverless", disabled: undefined });
    const stack = screen("stack");
    expect(stack.kind === "select" && stack.choices.map((choice) => [choice.value, choice.disabled !== undefined])).toEqual([
      // A frontend pairs with every server stack (spec 8).
      ["express", false],
      ["django", false],
      ["gin", false],
    ]);
    const capabilities = screen("capabilities");
    // Express composes every capability: redis-cache, the jobs, integration, observability and
    // operations capabilities, and those realised in Kubernetes and Terraform.
    expect(capabilities.kind === "checklist" && capabilities.choices.filter((choice) => !choice.disabled).map((choice) => choice.value))
      .toEqual([
        "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka", "feature-flags", "seed-data",
        "sentry", "prometheus", "opentelemetry", "elk", "synthetic-monitoring", "load-testing", "compliance-audit", "nginx",
        "autoscaling", "high-availability", "cloud-secrets", "edge-protection", "database-resilience", "disaster-recovery",
      ]);
  });

  it("changing the stack from the plan keeps valid answers and asks again, with a note, what it invalidates", async () => {
    const io = scriptedIO([
      ["shape", "backend"],
      ["action", "change:stack"],
      ["stack", "gin"],
    ]);
    const { answers } = await runBuilder({ name: "api" }, testContext(), io, planner);
    const afterChange = io.events.slice(io.events.indexOf('ask stack -> "gin"') + 1);
    // Every answer is still valid on Gin, Docker included (deployment.* serves Django and Gin):
    // nothing is asked again.
    expect(afterChange).toEqual([
      "show Plan",
      'ask action -> "create"',
    ]);
    const record = recordOf(answers);
    expect(record.backend).toMatchObject({
      stack: "gin",
      auth: { provider: "jwt" },
      // Still valid on Gin, so kept without asking.
      capabilities: { requested: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"] },
      deployment: ["docker"],
    });
    // A Gin backend on its own has no Node parts: the package manager answer is kept but not used.
    expect(answers.packageManager).toBe("npm");
    expect(record.packageManager).toBeUndefined();
  });

  it("answers that stop applying come back when their question applies again", async () => {
    const io = scriptedIO([
      ["framework", "vue"],
      ["frontendDeploy", ["vercel"]],
      ["action", "change:shape"],
      ["shape", "frontend"],
      ["action", "change:shape"],
      ["shape", "fullstack"],
    ]);
    const { answers } = await runBuilder({ name: "site" }, testContext(), io, planner);
    // The backend answers were kept while the project was frontend-only: nothing was asked again.
    const last = io.events.slice(io.events.lastIndexOf('ask shape -> "fullstack"') + 1);
    expect(last).toEqual(["fixed Database: PostgreSQL (the only server database)", "show Plan", 'ask action -> "create"']);
    expect(recordOf(answers)).toMatchObject({
      shape: "fullstack",
      backend: { stack: "express", deployment: ["docker"] },
      // Docker under Backend deploy targets covers both sides of a full-stack server project.
      frontend: { framework: "vue", deployment: ["vercel", "docker"] },
    });
  });

  it("asks the project name again, with the rule it breaks, as soon as an answer brings the rule in", async () => {
    const io = scriptedIO([["shape", "backend"], ["name", "my-api"]]);
    const { answers } = await runBuilder({ name: "My_API" }, testContext(), io, planner);
    expect(io.events.slice(0, 5)).toEqual([
      'ask shape -> "backend"',
      'ask architecture -> "server"',
      // Express brings in the npm package name rules.
      'ask stack -> "express"',
      expect.stringMatching(/^warn Project name: asked again\. .*npm package name: it must be lowercase/),
      'ask name -> "my-api"',
    ]);
    const name = io.screens.find((item) => item.step === "name")!.screen;
    expect(name).toMatchObject({ kind: "text", initial: "my-api" });
    expect(answers.name).toBe("my-api");
  });

  it("checks the destination folder where the name is typed", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-builder-"));
    try {
      await mkdir(path.join(root, "taken"));
      const io = scriptedIO([["name", "fresh"]]);
      await runBuilder({}, testContext({ cwd: root }), io, planner);
      const name = io.screens[0].screen;
      if (name.kind !== "text") throw new Error("the first question is the name");
      expect(name.validate("taken")).toContain("A folder named taken already exists here");
      expect(name.validate("")).toBe("Project name is required");
      expect(name.validate("fresh")).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("Angular rules out JavaScript instead of looping", async () => {
    const io = scriptedIO([["shape", "frontend"], ["framework", "angular"]]);
    const { answers } = await runBuilder({ name: "ng" }, testContext(), io, planner);
    const language = io.screens.find((item) => item.step === "language")!.screen;
    expect(language.kind === "select" && language.choices[1]).toMatchObject({ value: "javascript", disabled: "Angular is TypeScript only." });
    expect(answers.language).toBe("typescript");
    // The design question appears when a hero ships for Angular (the hero's manifest says so).
    expect(io.screens.some((item) => item.step === "design")).toBe(supportsUiTemplates("angular"));
  });

  it("switching the framework to Angular asks the language again with the reason", async () => {
    const io = scriptedIO([
      ["shape", "frontend"],
      ["framework", "vue"],
      ["language", "javascript"],
      ["action", "change:framework"],
      ["framework", "angular"],
    ]);
    const { answers } = await runBuilder({ name: "ng" }, testContext(), io, planner);
    expect(io.events).toContain("warn Frontend language: asked again because JavaScript is no longer available. Angular is TypeScript only.");
    expect(answers).toMatchObject({ framework: "angular", language: "typescript" });
  });

  // A hero that does not ship for Vue (none, once every hero is ported).
  const reactOnly = UI_STYLES.find((style) => !supportsUiTemplate(style.id, "vue"));
  it.skipIf(!reactOnly)("switching to a framework the chosen hero does not ship for asks the design again with the reason", async () => {
    const io = scriptedIO([
      ["shape", "frontend"],
      ["framework", "next"],
      ["design", "template"],
      ["action", "change:framework"],
      ["framework", "vue"],
      ["design", "starter"],
    ]);
    const { answers } = await runBuilder({ name: "site" }, testContext({ chooseUiStyle: async () => reactOnly!.id }), io, planner);
    expect(io.events).toContain(`warn Design: asked again because ${reactOnly!.label} hero is no longer available. ${unsupportedUiTemplateMessage(reactOnly!.id, "vue")}.`);
    expect(answers).toMatchObject({ framework: "vue", design: "starter" });
  });

  it("a hero opens the picker, and the plan's change menu shows it", async () => {
    const io = scriptedIO([["shape", "frontend"], ["design", "template"]]);
    const { answers } = await runBuilder({ name: "site" }, testContext({ chooseUiStyle: async () => "omni" }), io, planner);
    expect(answers.design).toBe("omni");
    const action = io.screens.at(-1)!.screen;
    expect(action.kind === "select" && action.choices.find((choice) => choice.value === "change:design")).toMatchObject({ hint: "Omni Vision template" });
  });

  it("stops at the plan when the person says no", async () => {
    const io = scriptedIO([["action", "cancel"]]);
    await expect(runBuilder({ name: "shop" }, testContext(), io, planner)).rejects.toBeInstanceOf(BuilderDeclinedError);
  });

  it("a plan that cannot be composed is reported, and only changes are offered", async () => {
    let calls = 0;
    const failing = async () => {
      calls += 1;
      if (calls === 1) throw new Error("composition refused");
      return ["(plan)"];
    };
    const io = scriptedIO([["action", "change:packageManager"], ["packageManager", "pnpm"]]);
    const { answers } = await runBuilder({ name: "shop" }, testContext(), io, failing);
    expect(io.events).toContain("warn This project cannot be created as answered: composition refused");
    const first = io.screens.find((item) => item.step === "action")!.screen;
    expect(first.kind === "select" && first.choices[0]).toMatchObject({ value: "create", disabled: expect.any(String) });
    expect(answers.packageManager).toBe("pnpm");
  });

  it("Django or Gin backend-only: the recommended capabilities are pre-ticked and Terraform asks for a cloud", async () => {
    const io = scriptedIO([
      ["shape", "backend"],
      ["stack", "django"],
      ["capabilities", ["redis-cache", "edge-protection"]],
      ["cloud", "gcp"],
    ]);
    const { answers } = await runBuilder({ name: "orders" }, testContext(), io, planner);
    const capabilities = io.screens.find((item) => item.step === "capabilities")!.screen;
    expect(capabilities.kind === "checklist" && capabilities.initial).toEqual([
      "redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx",
    ]);
    // edge-protection implies Terraform, which needs a cloud.
    expect(recordOf(answers).backend).toMatchObject({
      stack: "django",
      capabilities: { requested: ["redis-cache", "edge-protection"] },
      infrastructure: { kubernetes: false, terraform: "gcp" },
      // Docker is pre-ticked on every server stack.
      deployment: ["docker"],
    });
    expect(io.events.some((event) => event.startsWith("ask packageManager"))).toBe(false);
  });

  it("the serverless flow: platform, auth, applicable capabilities with refusal reasons, environments", async () => {
    const io = scriptedIO([
      ["shape", "backend"],
      ["architecture", "serverless"],
      ["platform", "supabase"],
      ["capabilities", ["sentry", "realtime"]],
      ["environments", ["dev", "prod", "preview"]],
    ]);
    const { answers } = await runBuilder({ name: "notes" }, futureContext(), io, planner);
    expect(io.events.map((event) => event.split(" ")[1])).toEqual([
      "shape", "architecture", "platform", "auth", "authOptions", "capabilities", "environments", "packageManager", "Plan", "action",
    ]);
    const capabilities = io.screens.find((item) => item.step === "capabilities")!.screen;
    expect(capabilities.kind === "checklist" && capabilities.choices.find((choice) => choice.value === "redis-cache")).toMatchObject({
      disabled: "Redis-cache is platform-managed on a serverless backend, so Praxis does not offer it there.",
    });
    expect(recordOf(answers).backend).toEqual({
      architecture: "serverless",
      platform: "supabase",
      auth: { provider: "platform", social: false, fineGrained: false },
      capabilities: { requested: ["realtime", "sentry"], resolved: ["realtime", "sentry"] },
      environments: ["dev", "prod", "preview"],
    });
  });

  it("the serverless flow with this build's availability: what the platforms cannot have yet is disabled, with the reason", async () => {
    const io = scriptedIO([
      ["shape", "fullstack"],
      ["architecture", "serverless"],
      ["platform", "convex"],
    ]);
    // The real plan: a dry composition of the configuration the builder hands over.
    const cwd = await mkdtemp(path.join(os.tmpdir(), "praxis-builder-serverless-"));
    const realPlanner = async (config: PraxisConfig) => renderPlan(planModel(await planProject(config, { cwd }), cwd));
    let answers;
    try {
      ({ answers } = await runBuilder({ name: "notes" }, testContext({ cwd }), io, realPlanner));
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
    const screen = (step: string) => io.screens.find((item) => item.step === step)!.screen;
    const disabled = (step: string) => {
      const shown = screen(step);
      return shown.kind === "select" || shown.kind === "checklist"
        ? shown.choices.filter((choice) => choice.disabled).map((choice) => choice.value)
        : [];
    };
    expect(disabled("platform")).toEqual([]);
    // Convex composes Clerk (with a React frontend), social sign-in, fine-grained
    // permissions and every capability that applies there (spec 6.4).
    expect(disabled("auth")).toEqual([]);
    expect(disabled("authOptions")).toEqual([]);
    const capabilities = screen("capabilities");
    const enabled = capabilities.kind === "checklist" ? capabilities.choices.filter((choice) => !choice.disabled).map((choice) => choice.value) : [];
    expect(enabled).toEqual(["background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "feature-flags", "seed-data", "sentry", "synthetic-monitoring", "load-testing"]);
    expect(disabled("frontendDeploy")).toEqual(["docker"]);
    expect(recordOf(answers).backend).toEqual({
      architecture: "serverless",
      platform: "convex",
      auth: { provider: "platform", social: false, fineGrained: false },
      capabilities: { requested: [], resolved: [] },
      environments: ["dev", "prod"],
    });
    const plan = io.plans.at(-1)!.join("\n");
    expect(plan).toContain("serverless.convex");
    expect(plan).toContain("convex/");
  });

  it.each(["convex", "supabase"] as const)("Clerk on %s: the choices the validator refuses are disabled with the reason (constraints.clerkOnServerless)", async (platform) => {
    const rule = CONSTRAINTS.clerkOnServerless[platform] as { frameworks: readonly string[]; includesSocial: boolean; refusals: Record<string, string> };
    const io = scriptedIO([
      ["shape", "fullstack"],
      ["architecture", "serverless"],
      ["platform", platform],
      ["auth", "clerk"],
    ]);
    const { answers } = await runBuilder({ name: "notes" }, testContext(), io, planner);
    const screen = (step: string) => io.screens.find((item) => item.step === step)!.screen;
    const disabled = (step: string) => {
      const shown = screen(step);
      return shown.kind === "select" || shown.kind === "checklist"
        ? Object.fromEntries(shown.choices.filter((choice) => choice.disabled).map((choice) => [choice.value, choice.disabled]))
        : {};
    };
    // The --auth values come from constraints.authProviders.
    const auth = screen("auth");
    expect(auth.kind === "select" && auth.choices.map((choice) => choice.value)).toEqual([...CONSTRAINTS.authProviders.serverless]);
    // Social sign-in: Clerk brings its own; fine-grained permissions where the platform refuses them beside Clerk.
    const authOptions = disabled("authOptions");
    expect(Object.keys(authOptions)).toEqual([
      ...(rule.includesSocial ? ["social"] : []),
      ...(rule.refusals["fine-grained-auth"] ? ["fine-grained"] : []),
    ]);
    if (rule.includesSocial) expect(authOptions.social).toMatch(/^Clerk includes social sign-in/);
    if (rule.refusals["fine-grained-auth"]) expect(authOptions["fine-grained"]).toContain(rule.refusals["fine-grained-auth"].slice(1));
    // Capabilities: the platform's own refusals and Clerk's, each with its reason.
    const capabilities = disabled("capabilities");
    for (const [capability, reason] of Object.entries(rule.refusals)) {
      if (capability === "fine-grained-auth") continue;
      expect(capabilities[capability], capability).toContain(reason.slice(1));
    }
    for (const capability of Object.keys(CONSTRAINTS.serverlessRefusals[platform])) {
      if (REQUESTABLE_CAPABILITIES.includes(capability as never)) expect(capabilities[capability], capability).toBeDefined();
    }
    // Frameworks: only those whose Clerk SDK hands the session to the platform client.
    const frameworks = disabled("framework");
    expect(Object.keys(frameworks)).toEqual(FRONTEND_FRAMEWORKS_V4.filter((framework) => !rule.frameworks.includes(framework)));
    for (const reason of Object.values(frameworks)) expect(reason).toMatch(new RegExp(`^Clerk on ${platform === "convex" ? "Convex" : "Supabase"} needs a frontend`));
    // The validator agrees: each disabled choice, taken anyway, is refused with exit code 2.
    const base = answersToRecord(answers) as Record<string, any>;
    const variants = [
      ...Object.keys(frameworks).map((framework) => ({ ...base, frontend: { ...base.frontend, framework, language: "typescript" } })),
      ...Object.keys(capabilities).map((capability) => ({ ...base, backend: { ...base.backend, capabilities: { requested: [capability] } } })),
      ...(authOptions.social ? [{ ...base, backend: { ...base.backend, auth: { ...base.backend.auth, social: true } } }] : []),
      ...(authOptions["fine-grained"] ? [{ ...base, backend: { ...base.backend, auth: { ...base.backend.auth, fineGrained: true } } }] : []),
    ];
    for (const variant of variants) {
      const error = (() => {
        try {
          normalizeConfig(variant);
        } catch (caught) {
          return caught;
        }
        return undefined;
      })();
      expect(error, JSON.stringify(variant)).toBeDefined();
      expect(exitCodeFor(error)).toBe(EXIT_CODES.usage);
    }
  });

  it("choosing Clerk on a platform from the plan asks again, with the reason, a framework it does not support", async () => {
    const io = scriptedIO([
      ["shape", "fullstack"],
      ["architecture", "serverless"],
      ["platform", "supabase"],
      ["authOptions", ["social"]],
      ["capabilities", ["search", "sentry"]],
      ["framework", "vue"],
      ["action", "change:auth"],
      ["auth", "clerk"],
      ["framework", "next"],
    ]);
    const { answers } = await runBuilder({ name: "notes" }, testContext(), io, planner);
    expect(io.events).toContainEqual(expect.stringMatching(/^warn Authentication options: asked again because Social sign-in is no longer available\. Clerk includes social sign-in/));
    expect(io.events).toContainEqual(expect.stringMatching(/^warn Capabilities: asked again because Elasticsearch search is no longer available\. Search keys its documents/));
    expect(io.events).toContainEqual(expect.stringMatching(/^warn Frontend framework: asked again because Vue is no longer available\. Clerk on Supabase needs a frontend/));
    expect(answers).toMatchObject({ auth: "clerk", authOptions: [], capabilities: ["sentry"], framework: "next" });
  });

  it("switching from server to serverless asks again only what the platform refuses", async () => {
    const io = scriptedIO([
      ["shape", "backend"],
      ["stack", "gin"],
      ["capabilities", ["redis-cache", "sentry"]],
      ["action", "change:architecture"],
      ["architecture", "serverless"],
    ]);
    const { answers } = await runBuilder({ name: "api" }, futureContext(), io, planner);
    expect(io.events).toContain("warn Authentication: asked again because JWT (built-in) is no longer available.");
    expect(io.events).toContainEqual(expect.stringMatching(/^warn Capabilities: asked again because Redis caching is no longer available\. Redis-cache is platform-managed/));
    // Sentry still applies: it is the starting answer of the question asked again.
    const again = io.screens.filter((item) => item.step === "capabilities").at(-1)!.screen;
    expect(again.kind === "checklist" && again.initial).toEqual(["sentry"]);
    expect(answers.capabilities).toEqual(["sentry"]);
  });

  it("full-stack Express: Docker is one choice for both sides, made under Backend deploy targets", async () => {
    const io = scriptedIO([["backendDeploy", []], ["frontendDeploy", ["vercel"]]]);
    const { answers, config } = await runBuilder({ name: "shop" }, testContext(), io, planner);
    const frontend = io.screens.find((item) => item.step === "frontendDeploy")!.screen;
    expect(frontend.kind === "checklist" && frontend.choices.find((choice) => choice.value === "docker")).toMatchObject({
      disabled: "Docker images cover both sides of a full-stack project in this build: choose Docker under Backend deploy targets.",
    });
    expect(frontend.kind === "checklist" && frontend.initial).toEqual([]);
    expect(recordOf(answers)).toMatchObject({ backend: { deployment: [] }, frontend: { deployment: ["vercel"] } });
    // No Docker files on either side.
    expect(config.deployment).not.toContain("docker");
  });

  it("full-stack Express: Docker under Backend deploy targets is shown locked on the frontend and follows a change", async () => {
    const io = scriptedIO([["action", "change:backendDeploy"], ["backendDeploy", ["railway"]]]);
    const { answers, config } = await runBuilder({ name: "shop" }, testContext(), io, planner);
    const first = io.screens.find((item) => item.step === "frontendDeploy")!.screen;
    expect(first.kind === "checklist" && first.choices.find((choice) => choice.value === "docker")).toMatchObject({
      locked: true,
      hint: "Written for both sides; chosen under Backend deploy targets.",
    });
    // Unticking Docker for the backend takes it off the frontend too, without asking again.
    const afterChange = io.events.slice(io.events.indexOf('ask backendDeploy -> ["railway"]') + 1);
    expect(afterChange).toEqual(["show Plan", 'ask action -> "create"']);
    expect(answers.frontendDeploy).toEqual([]);
    expect(recordOf(answers)).toMatchObject({ backend: { deployment: ["railway"] }, frontend: { deployment: [] } });
    expect(config.deployment).not.toContain("docker");
  });

  it("the change menu shows the frontend's Docker when the backend answer brings it", () => {
    const screen = actionScreen(
      { name: "shop", shape: "fullstack", architecture: "server", stack: "express", backendDeploy: ["docker"], frontendDeploy: ["vercel"] },
      testContext(),
      true,
    );
    expect(screen.kind === "select" && screen.choices.find((choice) => choice.value === "change:frontendDeploy")?.hint)
      .toBe("Vercel, Docker");
  });

  it("the change menu lists every question that applies, with its answer", () => {
    const screen = actionScreen(
      { name: "shop", shape: "frontend", framework: "vue", language: "typescript", frontendDeploy: [], packageManager: "pnpm" },
      testContext(),
      true,
    );
    expect(screen.kind === "select" && screen.choices.map((choice) => [choice.label, choice.hint ?? ""])).toEqual([
      ["Yes, create it", ""],
      ["Change: Project name", "shop"],
      ["Change: What you are building", "Frontend only"],
      ["Change: Frontend framework", "Vue"],
      ["Change: Frontend language", "TypeScript"],
      ["Change: Frontend deploy targets", "none"],
      ["Change: Package manager", "pnpm"],
      ["No, stop here", "nothing is written"],
    ]);
  });

  it("every question has a unique id and title", () => {
    expect(new Set(STEPS.map((step) => step.id)).size).toBe(STEPS.length);
    expect(new Set(STEPS.map((step) => step.title)).size).toBe(STEPS.length);
  });
});
