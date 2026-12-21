import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatDiffReport, runDiff } from "../../src/lifecycle/diff";
import { cleanupScratch, flowConfig, generate, proConfig, VERSION, withoutFingerprints } from "./helpers";

afterEach(cleanupScratch);

describe("praxiflow diff", () => {
  it("reports no changes on fresh output", async () => {
    for (const config of [
      flowConfig({
        projectType: "fullstack",
        frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "template", style: "sora" } },
        backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
        deployment: ["docker"],
      }),
      proConfig("go-gin", ["background-jobs"]),
    ]) {
      const project = await generate(config);
      const report = await runDiff({ cwd: project, praxisVersion: VERSION });
      expect(report.entries).toEqual([]);
      expect(report.versionNote).toBeUndefined();
      expect(formatDiffReport(report)).toContain("No changes: the project matches its foundation.");
    }
  });

  it("shows what changed relative to the foundation, and skips ignored, lock and secret contents", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("// @praxis:middleware", "// @praxis:middleware\napp.get(\"/api/orders\", (_request, response) => { response.json([]); });"));
    await writeFile(path.join(project, "src/orders.ts"), "export const orders = [];\n");
    await rm(path.join(project, "README.md"));
    await writeFile(path.join(project, ".env"), "JWT_SECRET=do-not-print\n");
    await writeFile(path.join(project, "package-lock.json"), "{}\n");
    await mkdir(path.join(project, "node_modules/x"), { recursive: true });
    await writeFile(path.join(project, "node_modules/x/index.js"), "x\n");
    await mkdir(path.join(project, "dist"), { recursive: true });
    await writeFile(path.join(project, "dist/server.js"), "built\n");

    const report = await runDiff({ cwd: project, praxisVersion: VERSION });
    expect(report.entries.map((entry) => [entry.status, entry.path])).toEqual([
      ["deleted", "README.md"],
      ["added", "src/orders.ts"],
      ["modified", "src/server.ts"],
    ]);
    expect(report.lockfiles).toEqual(["package-lock.json"]);
    const server_ = report.entries.find((entry) => entry.path === "src/server.ts");
    expect(server_?.patch).toContain("+app.get(\"/api/orders\"");
    expect(server_).toMatchObject({ additions: 1, deletions: 0 });
    const text = formatDiffReport(report);
    expect(text).toContain("1 modified, 1 added, 1 deleted.");
    expect(text).not.toContain("do-not-print");
    expect(formatDiffReport(await runDiff({ cwd: project, praxisVersion: VERSION, stat: true }), { stat: true }))
      .not.toContain("@@");
  });

  it("lists a secret file that .gitignore does not cover without printing it", async () => {
    const project = await generate(flowConfig());
    const ignore = path.join(project, ".gitignore");
    await writeFile(ignore, (await readFile(ignore, "utf8")).replace(/^\.env$/m, ""));
    await writeFile(path.join(project, ".env"), "JWT_SECRET=do-not-print\n");
    const report = await runDiff({ cwd: project, praxisVersion: VERSION });
    expect(report.entries).toContainEqual(expect.objectContaining({ path: ".env", secret: true }));
    expect(JSON.stringify(report)).not.toContain("do-not-print");
  });

  it("says when the foundation comes from another Praxis version", async () => {
    const project = await generate(flowConfig());
    await withoutFingerprints(project);
    const report = await runDiff({ cwd: project, praxisVersion: "10.0.0" });
    expect(report.versionNote).toContain(`npx praxiflow@${VERSION} diff`);
    expect(report.fingerprints).toBe("missing");
  });
});
