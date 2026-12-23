import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { applyAnswers } from "../../src/cli/answers";
import { parseCommand } from "../../src/cli/command";
import { generateProject } from "../../src/generator/generate";
// @ts-expect-error -- plain ESM scripts without type declarations
import { BACKENDS, CORE_PAIRS, FRONTENDS, FULLSTACK_TARGETS, fullstackTargetsForTier, pairArguments } from "../../scripts/runtime/fullstack.mjs";

type PairTarget = { id: string; frontend: string; backend: string; tier: string; args: string[] };

const roots: string[] = [];
afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

describe("full-stack pair targets (spec 13: representative set on pull requests, every pair nightly)", () => {
  it("lists every frontend with every backend", () => {
    expect(FRONTENDS).toEqual(["next", "vite", "vue", "astro", "angular"]);
    expect(BACKENDS).toEqual(["express", "django", "gin", "convex", "supabase"]);
    const pairs = (FULLSTACK_TARGETS as PairTarget[]).map((target) => `${target.frontend}+${target.backend}`);
    expect(new Set(pairs).size).toBe(25);
    expect(fullstackTargetsForTier("nightly")).toHaveLength(25);
  });

  it("runs each frontend once and each backend once in the core tier", () => {
    const core = fullstackTargetsForTier("core") as PairTarget[];
    expect(core.map((target) => target.id).sort()).toEqual([
      "fullstack-angular-convex",
      "fullstack-astro-supabase",
      "fullstack-next-django",
      "fullstack-vite-gin",
      "fullstack-vue-express",
    ]);
    expect(new Set(core.map((target) => target.frontend)).size).toBe(5);
    expect(new Set(core.map((target) => target.backend)).size).toBe(5);
    expect(CORE_PAIRS).toHaveLength(5);
  });

  it.each(FULLSTACK_TARGETS.map((target: PairTarget) => [target.id, target] as const))(
    "%s: the flags describe a full-stack project the CLI composes",
    async (_id, target: PairTarget) => {
      const parsed = parseCommand([target.id, ...target.args, "--no-install", "--no-git"]);
      expect(parsed.kind).toBe("create");
      const answers = (parsed as { answers?: Record<string, unknown> }).answers;
      const raw = applyAnswers(answers as never);
      expect(raw).toMatchObject({ shape: "fullstack", frontend: { framework: target.frontend } });
      if (["express", "django", "gin"].includes(target.backend)) {
        // Server pairs carry the e2e script and the Compose stack the harness starts.
        const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pair-"));
        roots.push(root);
        const project = await generateProject({ ...raw, name: "pair", installDependencies: false, initializeGit: false } as never, { cwd: root });
        for (const file of ["e2e/api.e2e.mts", "docker-compose.yml", "frontend/Dockerfile.frontend"]) {
          expect(existsSync(path.join(project, file)), file).toBe(true);
        }
      }
    },
    60_000,
  );

  it("passes the stack and the platform as flags", () => {
    expect(pairArguments("next", "django")).toEqual(expect.arrayContaining(["--stack", "django", "--deploy", "docker"]));
    expect(pairArguments("angular", "convex")).toEqual(expect.arrayContaining(["--architecture", "serverless", "--platform", "convex"]));
  });
});
