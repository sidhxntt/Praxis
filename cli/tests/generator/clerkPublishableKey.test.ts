import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { runDoctor } from "../../src/lifecycle/doctor";
import { writeFingerprints } from "../../src/lifecycle/fingerprints";

// Found by a live test against a Clerk development instance: @clerk/express
// needs the publishable key as well as the secret key, and a backend started
// from .env.example without it answered 500 to every request.

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function clerkProject(projectType: "backend" | "fullstack", praxisVersion: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-clerk-"));
  roots.push(root);
  const config = validateConfig({
    schemaVersion: 1,
    name: "clerk-api",
    projectType,
    language: "typescript",
    packageManager: "npm",
    ...(projectType === "fullstack" ? { frontend: { framework: "next", styling: "tailwind-shadcn" } } : {}),
    backend: { framework: "express", database: "none", auth: "clerk", cache: "none" },
    deployment: [],
    installDependencies: false,
    initializeGit: false,
  });
  return generateProject(config, { cwd: root, praxisVersion });
}

describe("Clerk backend environment", () => {
  it.each(["backend", "fullstack"] as const)("%s: .env.example and the README list both Clerk keys", async (projectType) => {
    const project = await clerkProject(projectType, "9.9.9");
    const backend = projectType === "fullstack" ? path.join(project, "backend") : project;
    const example = await readFile(path.join(backend, ".env.example"), "utf8");
    // Empty, with a note after the quotes (a default-rules secret scan would otherwise read the next line as the value).
    expect(example).toMatch(/^CLERK_PUBLISHABLE_KEY="" # required: /m);
    expect(example).toMatch(/^CLERK_SECRET_KEY="" # required: /m);
    const readme = await readFile(path.join(backend, "README.md"), "utf8");
    expect(readme).toContain("| `CLERK_PUBLISHABLE_KEY` |");
  });

  it("doctor flags a project without the publishable key and --fix adds it", async () => {
    const project = await clerkProject("backend", "1.4.5");
    const file = path.join(project, ".env.example");
    // As 1.4.5 wrote it: both keys plain empty, the publishable key missing.
    const fresh = (await readFile(file, "utf8")).replace(/^(CLERK_[A-Z_]+_KEY)="" # .*$/gm, "$1=");
    await writeFile(file, fresh.replace("CLERK_PUBLISHABLE_KEY=\n", ""));
    await writeFingerprints(project, "1.4.5");

    const report = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    const defects = report.findings.filter((item) => item.code === "known-defect");
    expect(defects.map((item) => item.message).join("\n")).toContain("publishable-key");

    await runDoctor({ cwd: project, praxisVersion: "9.9.9", fix: true });
    expect(await readFile(file, "utf8")).toBe(fresh);
    const after = await runDoctor({ cwd: project, praxisVersion: "9.9.9" });
    expect(after.findings.filter((item) => item.code === "known-defect")).toEqual([]);
  });
});

describe("Clerk React frontends are Clerk Core 3", () => {
  it.each([
    ["express", { architecture: "server", stack: "express", auth: { provider: "clerk" } }],
    ["convex", { architecture: "serverless", platform: "convex", auth: { provider: "clerk" } }],
    ["supabase", { architecture: "serverless", platform: "supabase", auth: { provider: "clerk" } }],
  ] as const)("Vite beside %s uses @clerk/react 6 (not the deprecated @clerk/clerk-react)", async (_label, backend) => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-clerk-vite-"));
    roots.push(root);
    const config = validateConfig({
      schemaVersion: 4,
      name: "clerk-vite",
      shape: "fullstack",
      backend,
      frontend: { framework: "vite" },
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
    });
    const project = await generateProject(config, { cwd: root, praxisVersion: "9.9.9" });
    const frontend = JSON.parse(await readFile(path.join(project, "frontend", "package.json"), "utf8"));
    expect(frontend.dependencies["@clerk/react"]).toMatch(/^6\.\d+\.\d+$/);
    expect(frontend.dependencies["@clerk/clerk-react"]).toBeUndefined();
    const sources = (await readdir(path.join(project, "frontend", "src"), { recursive: true, withFileTypes: true }))
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name));
    const importing: string[] = [];
    for (const file of sources) if ((await readFile(file, "utf8")).includes("@clerk/clerk-react")) importing.push(file);
    expect(importing).toEqual([]);
    expect((await Promise.all(sources.map((file) => readFile(file, "utf8")))).some((text) => text.includes('from "@clerk/react"'))).toBe(true);
  });
});
