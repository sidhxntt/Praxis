import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NEXT_AGENTS_MD, NEXT_AGENTS_MD_VERSION } from "../../src/agentDocs/frameworks";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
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
