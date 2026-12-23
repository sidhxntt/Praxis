import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NEXT_AGENTS_MD, NEXT_AGENTS_MD_VERSION } from "../../src/agentDocs/frameworks";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { loadFrameworkRewrites } from "../../src/lifecycle/framework";
import { cleanupScratch, flowConfig, generate, VERSION } from "./helpers";

afterEach(cleanupScratch);

const templatesRoot = path.resolve(__dirname, "../../templates");

/**
 * What next@16.5.2 writes on the first `next build` and `next dev` of a
 * Praxis Next.js app (captured from real runs). The template ships the build
 * forms; the dev form of next-env.d.ts and a reformatted older tsconfig must
 * not count as drift either.
 */
const NEXT_ENV_BUILD = `/// <reference types="next" />
/// <reference types="next/image-types/global" />
import "./.next/types/routes.d.ts";
import "./.next/types/root-params.d.ts";

// NOTE: This file should not be edited
// see https://nextjs.org/docs/app/api-reference/config/typescript for more information.
`;
const NEXT_ENV_DEV = NEXT_ENV_BUILD.replace(/\.next\/types\//g, ".next/dev/types/");

const nextFullstack = () => flowConfig({
  projectType: "fullstack",
  frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
  backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
  deployment: ["docker"],
});
const nextFrontend = () => flowConfig({
  projectType: "frontend",
  frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
  backend: undefined,
});

async function clean(project: string): Promise<void> {
  const diff = await runDiff({ cwd: project, praxisVersion: VERSION });
  expect(diff.entries.map((entry) => `${entry.status} ${entry.path}`)).toEqual([]);
  const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
  expect(doctor.findings).toEqual([]);
  expect(doctor.ok).toBe(true);
}

describe("files Next.js rewrites", () => {
  it("ships tsconfig.json and next-env.d.ts exactly as next build writes them", async () => {
    const project = await generate(nextFullstack());
    expect(await readFile(path.join(project, "frontend/next-env.d.ts"), "utf8")).toBe(NEXT_ENV_BUILD);
    const tsconfig = await readFile(path.join(project, "frontend/tsconfig.json"), "utf8");
    // Next writes JSON.stringify(value, null, 2) plus a newline, with its plugin and type folders.
    const parsed = JSON.parse(tsconfig);
    expect(tsconfig).toBe(`${JSON.stringify(parsed, null, 2)}\n`);
    expect(parsed.compilerOptions.plugins).toEqual([{ name: "next" }]);
    expect(parsed.include).toEqual(expect.arrayContaining([".next/types/**/*.ts", ".next/dev/types/**/*.ts"]));
    expect(await readFile(path.join(project, "frontend/AGENTS.md"), "utf8")).toBe(NEXT_AGENTS_MD);
    await clean(project);
  });

  it("keeps the AGENTS.md blocks in step with the Next.js version frontend.next installs", async () => {
    const manifest = JSON.parse(await readFile(path.join(templatesRoot, "frontend.next/manifest.json"), "utf8"));
    expect(manifest.packages[0].dependencies.next).toBe(NEXT_AGENTS_MD_VERSION);
  });

  it("does not report next dev's next-env.d.ts, a reformatted tsconfig or newer AGENTS.md blocks as drift", async () => {
    const project = await generate(nextFullstack());
    const frontend = path.join(project, "frontend");
    await writeFile(path.join(frontend, "next-env.d.ts"), NEXT_ENV_DEV);
    // A compact tsconfig without Next's additions, as an older template had it.
    const tsconfig = JSON.parse(await readFile(path.join(frontend, "tsconfig.json"), "utf8"));
    tsconfig.compilerOptions.plugins = undefined;
    tsconfig.include = tsconfig.include.filter((item: string) => !item.startsWith(".next/dev/"));
    await writeFile(path.join(frontend, "tsconfig.json"), JSON.stringify(tsconfig));
    // A newer Next.js rewrites its blocks and adds the opt-in feedback block.
    await writeFile(
      path.join(frontend, "AGENTS.md"),
      `${NEXT_AGENTS_MD.replace("Heed deprecation notices.", "Heed deprecation notices. (newer wording)")}\n<!-- BEGIN:nextjs-agent-feedback -->\n\n## Report Next.js feedback\n\n<!-- END:nextjs-agent-feedback -->\n`,
    );
    await clean(project);
  });

  it("does not report Next.js deleting its own files, but does report real edits", async () => {
    const project = await generate(nextFullstack());
    const frontend = path.join(project, "frontend");
    await rm(path.join(frontend, "next-env.d.ts"));
    await rm(path.join(frontend, "AGENTS.md"));
    await clean(project);

    await writeFile(path.join(frontend, "AGENTS.md"), `${NEXT_AGENTS_MD}\nUse the app router only.\n`);
    const tsconfig = JSON.parse(await readFile(path.join(frontend, "tsconfig.json"), "utf8"));
    tsconfig.compilerOptions.strict = false;
    await writeFile(path.join(frontend, "tsconfig.json"), `${JSON.stringify(tsconfig, null, 2)}\n`);
    const diff = await runDiff({ cwd: project, praxisVersion: VERSION });
    expect(diff.entries.map((entry) => `${entry.status} ${entry.path}`)).toEqual([
      "modified frontend/AGENTS.md",
      "modified frontend/tsconfig.json",
    ]);
  });

  it("ends a Next.js frontend's AGENTS.md with Next's blocks, as next dev would append them", async () => {
    const project = await generate(nextFrontend());
    const agents = await readFile(path.join(project, "AGENTS.md"), "utf8");
    expect(agents.startsWith("# AGENTS.md — app\n")).toBe(true);
    expect(agents.endsWith(`\n\n${NEXT_AGENTS_MD}`)).toBe(true);
    await clean(project);
  });

  it("add takes the new AGENTS.md and keeps the Next.js blocks the project has", async () => {
    const project = await generate(nextFrontend());
    const newer = NEXT_AGENTS_MD.replace("Heed deprecation notices.", "Heed deprecation notices. (newer wording)");
    const agentsPath = path.join(project, "AGENTS.md");
    const agents = await readFile(agentsPath, "utf8");
    await writeFile(agentsPath, agents.replace(NEXT_AGENTS_MD, newer));
    await writeFile(path.join(project, "next-env.d.ts"), NEXT_ENV_DEV);

    const result = await addModule("deployment.docker", { cwd: project, praxisVersion: VERSION, install: false });
    expect(result.status).toBe("added");
    expect(result.changes.find((change) => change.path === "AGENTS.md")).toMatchObject({ method: "foundation" });
    expect(result.changes.map((change) => change.path)).not.toContain("next-env.d.ts");
    const after = await readFile(agentsPath, "utf8");
    expect(after).toContain("(newer wording)");
    expect(after).not.toContain("`deployment.docker`");
    expect(after).toContain("Docker Compose");
    expect(await readFile(path.join(project, "next-env.d.ts"), "utf8")).toBe(NEXT_ENV_DEV);
    await clean(project);
  });
});

/**
 * What each frontend wrote by itself in a real install, build, dev, lint and
 * test of a generated Praxis project (Vite 8.4, Vue 3 with vue-tsc, Astro
 * 7.5, Angular 22.3, Next.js 16.5; TypeScript and JavaScript): only these
 * files, besides the lockfile and build output. Vite's timestamped config is
 * not written in a normal run (it goes to node_modules/.vite-temp) but is left
 * beside vite.config when that folder cannot be written.
 */
const FRAMEWORK_OUTPUT: Record<string, Array<{ path: string; contents: string; language?: "typescript" }>> = {
  vite: [
    { path: "vite.config.ts.timestamp-1797829000759-8f1c2d.mjs", contents: "export default {};\n", language: "typescript" },
  ],
  vue: [
    {
      path: "tsconfig.tsbuildinfo",
      contents: '{"root":["./src/main.ts","./src/app.vue"],"version":"5.9.3"}',
      language: "typescript",
    },
    { path: "vite.config.ts.timestamp-1797829000759-8f1c2d.mjs", contents: "export default {};\n", language: "typescript" },
  ],
  astro: [
    { path: ".astro/types.d.ts", contents: '/// <reference types="astro/client" />\n' },
    { path: ".astro/content.d.ts", contents: "declare module 'astro:content' {}\n" },
    { path: ".astro/settings.json", contents: '{\n\t"_variables": {\n\t\t"lastUpdateCheck": 1797829000759\n\t}\n}' },
    { path: ".astro/dev.json", contents: '{"pid":4242,"port":4321}' },
    { path: ".astro/dev.log", contents: "astro dev\n" },
  ],
  angular: [
    { path: ".angular/cache/22.3.1/app/application/.tsbuildinfo", contents: "{}" },
    { path: ".angular/cache/22.3.1/app/application/angular-compiler.db", contents: "\u0000db" },
    { path: ".angular/cache/22.3.1/app/dev-server/.tsbuildinfo", contents: "{}" },
  ],
  next: [
    { path: "next-env.d.ts", contents: NEXT_ENV_DEV, language: "typescript" },
    { path: ".next/BUILD_ID", contents: "x1" },
    { path: ".next/cache/.tsbuildinfo", contents: "{}" },
  ],
};

const frameworkConfig = (framework: string, language: "typescript" | "javascript", fullstack: boolean) =>
  fullstack
    ? flowConfig({
      projectType: "fullstack",
      language,
      frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
    })
    : flowConfig({
      projectType: "frontend",
      language,
      frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: undefined,
    });

// Each case generates a project, runs the framework's rewrites and doctor; with
// foundation.design's kit in every frontend project a case can take more than
// 30 s under the full suite's load (about 5 s alone). This file failed on that timeout before the kit too.
describe("files each frontend framework rewrites, declared by its module", { timeout: 90_000 }, () => {
  it("lists every framework's rewrites in its own manifest", async () => {
    const declared: Record<string, string[]> = {};
    for (const framework of Object.keys(FRAMEWORK_OUTPUT)) {
      const manifest = JSON.parse(await readFile(path.join(templatesRoot, `frontend.${framework}/manifest.json`), "utf8"));
      declared[framework] = manifest.rewrites.map((item: { path: string }) => item.path);
    }
    expect(declared).toEqual({
      vite: ["vite.config.*.timestamp-*.mjs"],
      vue: ["tsconfig.tsbuildinfo", "vite.config.*.timestamp-*.mjs"],
      astro: [".astro/"],
      angular: [".angular/"],
      next: ["next-env.d.ts", "tsconfig.json", "AGENTS.md", ".next/"],
    });
  });

  it("resolves them below the frontend folder of a full-stack project", async () => {
    const rewrites = await loadFrameworkRewrites(frameworkConfig("astro", "typescript", true), templatesRoot);
    // The Express backend's generated Prisma client is owned too, below backend/.
    expect(rewrites.files.map((file) => file.path)[0]).toBe("frontend/**/.astro/");
    expect(rewrites.owns("backend/src/generated/prisma/client.ts")).toBe(true);
    expect(rewrites.owns("frontend/src/generated/prisma/client.ts")).toBe(false);
    expect(rewrites.owns("frontend/.astro/types.d.ts")).toBe(true);
    expect(rewrites.owns(".astro/types.d.ts")).toBe(false);
    expect(rewrites.owns("frontend/src/pages/index.astro")).toBe(false);
    const next = await loadFrameworkRewrites(frameworkConfig("next", "typescript", true), templatesRoot);
    expect(next.rule("frontend/next-env.d.ts")?.rule).toBe("owned");
    expect(next.rule("frontend/src/next-env.d.ts")).toBeUndefined();
    expect(next.rule("frontend/tsconfig.json")?.rule).toBe("next-tsconfig");
    const vue = await loadFrameworkRewrites(frameworkConfig("vue", "javascript", false), templatesRoot);
    // vue-tsc only runs for TypeScript.
    expect(vue.files.map((file) => file.path)).toEqual(["vite.config.*.timestamp-*.mjs"]);
  });

  for (const framework of Object.keys(FRAMEWORK_OUTPUT)) {
    for (const language of framework === "angular" ? ["typescript" as const] : ["typescript" as const, "javascript" as const]) {
      for (const fullstack of [false, true]) {
        it(`${framework} (${language}, ${fullstack ? "full-stack" : "frontend"}): what the framework writes is not drift, even when .gitignore does not cover it`, async () => {
          const project = await generate(frameworkConfig(framework, language, fullstack));
          const app = fullstack ? path.join(project, "frontend") : project;
          const written = FRAMEWORK_OUTPUT[framework].filter((file) => !file.language || file.language === language);
          for (const file of written) {
            await mkdir(path.dirname(path.join(app, file.path)), { recursive: true });
            await writeFile(path.join(app, file.path), file.contents);
          }
          await clean(project);

          // The tolerance comes from the module, not from .gitignore.
          const gitignore = path.join(app, ".gitignore");
          await writeFile(gitignore, "node_modules/\n");
          const diff = await runDiff({ cwd: project, praxisVersion: VERSION });
          expect(diff.entries.map((entry) => `${entry.status} ${entry.path}`)).toEqual([
            `modified ${fullstack ? "frontend/" : ""}.gitignore`,
          ]);

          // add keeps them, and a real edit next to them is still reported.
          const added = await addModule("deployment.docker", { cwd: project, praxisVersion: VERSION, install: false });
          expect(added.status).toBe("added");
          for (const file of written) {
            expect(await readFile(path.join(app, file.path), "utf8")).toBe(file.contents);
          }
          await writeFile(path.join(app, ".astro-notes"), "mine\n");
          const after = await runDiff({ cwd: project, praxisVersion: VERSION });
          expect(after.entries.map((entry) => entry.path)).toContain(`${fullstack ? "frontend/" : ""}.astro-notes`);
          const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
          expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
        });
      }
    }
  }
});
