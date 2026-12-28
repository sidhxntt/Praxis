import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runUpgrade } from "../../src/lifecycle/upgrade";

// foundation.design: the design and agent kit every project with a frontend
// gets (docs/design-kit.md). Frontend-only for each framework, full-stack
// beside a server and a serverless backend, nothing for a backend alone.

const VERSION = "9.9.9";
const TEMPLATE = path.resolve("templates/foundation.design");
const SKILLS = ["brand", "threejs", "web-design", "web-motion"];
const GUIDES = [
  "README.md", "claude-code.md", "context.md", "parallel-work.md", "payments.md", "security.md", "skills.md", "tasks.md",
];
const FRAMEWORKS = ["next", "vite", "vue", "astro", "angular"] as const;

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(input: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-design-kit-"));
  roots.push(root);
  return generateProject(validateConfig({ ...input, installDependencies: false, initializeGit: false }), {
    cwd: root,
    praxisVersion: VERSION,
  });
}

function frontendOnly(framework: (typeof FRAMEWORKS)[number], ui?: string) {
  return {
    schemaVersion: 4,
    name: `site-${framework}`,
    shape: "frontend",
    frontend: { framework, ...(ui ? { ui: { mode: "template", style: ui } } : {}), deployment: [] },
    packageManager: "npm",
  };
}

async function files(root: string, relative = ""): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...await files(root, child));
    else found.push(child);
  }
  return found.sort();
}

const digest = async (file: string) => createHash("sha256").update(await readFile(file)).digest("hex");
const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

/** The kit is in the project, byte for byte as the template stores it, and the agent files point at it. */
async function expectKit(project: string, frontend: string): Promise<void> {
  expect((await readdir(path.join(project, ".claude/skills"))).sort()).toEqual(SKILLS);
  for (const skill of SKILLS) {
    expect(existsSync(path.join(project, ".claude/skills", skill, "SKILL.md")), skill).toBe(true);
  }
  expect((await readdir(path.join(project, "docs/agents"))).sort()).toEqual(GUIDES);

  // Every file, binary or text, is copied exactly: pictures, fonts and scripts.
  const template = await files(path.join(TEMPLATE, "files/skills"));
  expect(await files(path.join(project, ".claude/skills"))).toEqual(template);
  for (const file of template) {
    expect(await digest(path.join(project, ".claude/skills", file)), file)
      .toBe(await digest(path.join(TEMPLATE, "files/skills", file)));
    const executable = ((await stat(path.join(TEMPLATE, "files/skills", file))).mode & 0o111) !== 0;
    expect(((await stat(path.join(project, ".claude/skills", file))).mode & 0o111) !== 0, file).toBe(executable);
  }

  const designPath = frontend ? `${frontend}/DESIGN.md` : "DESIGN.md";
  const design = await read(project, designPath);
  expect(design).toMatch(/^---\nversion: "alpha"\n/);
  expect(design.indexOf("\n## Design decisions\n")).toBeGreaterThan(0);
  expect(design.indexOf("\n## Design decisions\n")).toBeLessThan(design.indexOf("\n## Overview\n"));
  for (const heading of ["### Product", "### Look", "### Decision log"]) expect(design, heading).toContain(`\n${heading}\n`);
  const name = JSON.parse(await read(project, "praxis.config.json")).name as string;
  expect(design).toContain(`| Name | ${name} |`);
  expect(design).not.toMatch(/\{\{[A-Za-z]+\}\}/);

  const agents = await read(project, "AGENTS.md");
  expect(agents).toContain("## Design and agent workflow");
  expect(agents).toContain("`.claude/skills/web-design`");
  expect(agents).toContain("`.claude/skills/brand`");
  expect(agents).toContain("`docs/agents/README.md`");
  expect(agents).toContain(`\`${designPath}\``);
  const claude = await read(project, "CLAUDE.md");
  expect(claude).toContain("@AGENTS.md");
  expect(claude).toContain(".claude/skills/web-design");
  expect(claude).toContain(designPath);

  const record = JSON.parse(await read(project, "praxis.config.json")) as { modules: string[] };
  expect(record.modules).toContain("foundation.design");

}

async function expectExactDoctor(project: string): Promise<void> {
  const report = await runDoctor({ cwd: project, praxisVersion: VERSION });
  expect(report.fingerprints).toBe("valid");
  expect(report.findings.filter((finding) => finding.severity !== "info"), JSON.stringify(report.findings, null, 2)).toEqual([]);
  expect(report.ok).toBe(true);
}

describe("foundation.design", () => {
  it.each(FRAMEWORKS)("gives a %s frontend the kit, with DESIGN.md at the project root", async (framework) => {
    const project = await generate(frontendOnly(framework));
    await expectKit(project, "");
    await expectExactDoctor(project);
    // `eslint .` runs at the root of a frontend project; the skills' scripts are not its code.
    const eslint = (await readdir(project)).find((file) => /^eslint\.config\.(js|mjs)$/.test(file));
    expect(await read(project, eslint!)).toContain('".claude/**"');
  });

  it("keeps a selected UI template's DESIGN.md and adds the design decisions to it", async () => {
    const project = await generate(frontendOnly("next", "omni"));
    await expectKit(project, "");
    const design = await read(project, "DESIGN.md");
    expect(design).toMatch(/^---\nversion: "alpha"\nname: "Omni Vision"\n/);
    expect(design).toContain("## Page reference");
  });

  it("puts the skills at the root and DESIGN.md in frontend/ beside a server backend", async () => {
    const project = await generate({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" } },
      frontend: { framework: "next", deployment: [] },
      packageManager: "npm",
    });
    await expectKit(project, "frontend");
    expect(existsSync(path.join(project, "DESIGN.md"))).toBe(false);
    expect(existsSync(path.join(project, "frontend/.claude"))).toBe(false);
    await expectExactDoctor(project);
  });

  it("does the same beside a serverless backend and a Django backend", async () => {
    const convex = await generate({
      schemaVersion: 4,
      name: "notes",
      shape: "fullstack",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
      frontend: { framework: "vite", deployment: [] },
      packageManager: "npm",
    });
    await expectKit(convex, "frontend");
    await expectExactDoctor(convex);
    // The Convex backend's `eslint .` runs at the project root, where the skills are.
    expect(await read(convex, "eslint.config.mjs")).toContain('".claude/**"');
    const django = await generate({
      schemaVersion: 4,
      name: "ledger",
      shape: "fullstack",
      backend: { architecture: "server", stack: "django", auth: { provider: "jwt" } },
      frontend: { framework: "vue", deployment: [] },
      packageManager: "npm",
    });
    await expectKit(django, "frontend");
  });

  it.each([
    ["express", { architecture: "server", stack: "express", auth: { provider: "jwt" } }],
    ["gin", { architecture: "server", stack: "gin", auth: { provider: "jwt" } }],
    ["supabase", { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } }],
  ])("gives a %s backend alone nothing of it", async (_label, backend) => {
    const project = await generate({
      schemaVersion: 4, name: "api", shape: "backend", backend, ...(backend.stack === "gin" ? {} : { packageManager: "npm" }),
    });
    expect(existsSync(path.join(project, ".claude"))).toBe(false);
    expect(existsSync(path.join(project, "docs/agents"))).toBe(false);
    expect(await read(project, "AGENTS.md")).not.toContain("## Design and agent workflow");
    expect(await read(project, "CLAUDE.md")).not.toContain("web-design");
    expect(JSON.parse(await read(project, "praxis.config.json")).modules).not.toContain("foundation.design");
  });

  it("leaves upgrade with nothing to do on a project this version wrote", async () => {
    const project = await generate(frontendOnly("vite"));
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report).toMatchObject({ ok: true, status: "up-to-date", applied: [], manual: [] });
  });

  it("ships the licence of each open-source skill, and links that lead somewhere", async () => {
    expect(await read(TEMPLATE, "files/skills/threejs/LICENSE")).toContain("MIT License");
    expect(await read(TEMPLATE, "files/skills/web-motion/LICENSE")).toContain("MIT License");
    const broken: string[] = [];
    // The MIT skills are kept as their authors wrote them.
    for (const file of (await files(path.join(TEMPLATE, "files"))).filter((item) => item.endsWith(".md") && !/^skills\/(threejs|web-motion)\//.test(item))) {
      // As a project has them: skills in .claude/skills, guides in docs/agents.
      const home = file.replace(/^skills\//, ".claude/skills/").replace(/^agents\//, "docs/agents/");
      for (const [, link] of (await read(TEMPLATE, `files/${file}`)).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
        const target = path.posix.join(path.posix.dirname(home), link);
        const source = target.replace(/^\.claude\/skills\//, "skills/").replace(/^docs\/agents\//, "agents/");
        if (!existsSync(path.join(TEMPLATE, "files", source)) && !/^(AGENTS|CLAUDE|README)\.md$/.test(target)) broken.push(`${file}: ${link}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it("ships no personal data, emails or keys", async () => {
    const offenders: string[] = [];
    for (const file of await files(path.join(TEMPLATE, "files"))) {
      if (/\.(woff2|webp|m4a|wav)$/.test(file) || file.includes("/vendor/")) continue;
      const text = await read(TEMPLATE, `files/${file}`);
      for (const email of text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/g) ?? []) {
        if (!/@example\.(com|org)$/.test(email)) offenders.push(`${file}: ${email}`);
      }
      if (/\bsk-[A-Za-z0-9]{16,}|\bsk_live_[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}/.test(text)) offenders.push(`${file}: key`);
      if (/\{\{[A-Za-z]+\}\}/.test(text)) offenders.push(`${file}: template token`);
    }
    expect(offenders).toEqual([]);
  });
});
