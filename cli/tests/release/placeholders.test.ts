import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error The release scripts are plain ESM without type declarations.
import { findPlaceholders } from "../../scripts/release/check-placeholders.mjs";

const run = promisify(execFile);
const SCRIPT = path.resolve("scripts/release/check-placeholders.mjs");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function templates(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-placeholders-"));
  roots.push(root);
  for (const [file, contents] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), contents);
  }
  return root;
}

async function guard(root: string): Promise<{ code: number; output: string }> {
  try {
    const { stdout, stderr } = await run(process.execPath, [SCRIPT, root]);
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const failure = error as { code: number; stdout: string; stderr: string };
    return { code: failure.code, output: failure.stdout + failure.stderr };
  }
}

// The release guard (RELEASING.md, "Placeholder content"): publishing stops
// while Construct placeholder content is in the templates. It is not part of
// npm test; these tests check the guard itself, and that it sees today's kit.
describe("release:check-placeholders", () => {
  it("passes on templates without placeholder content", async () => {
    const root = await templates({ "frontend.next/files/README.md": "# Site\n", "ui.x/font.woff2": "\0binary" });
    expect(await findPlaceholders(root)).toEqual([]);
    expect(await guard(root)).toMatchObject({ code: 0 });
  });

  it("fails on a marker in any file and on the manifest of unmarked files", async () => {
    const root = await templates({
      "kit/files/a.md": "<!-- construct-placeholder: temporary content, replace before release -->\n# A\n",
      "kit/files/b.mjs": "#!/usr/bin/env node\n// construct-placeholder: temporary content, replace before release\n",
      "kit/construct-placeholder.json": "{\"files\":[]}\n",
      "other/clean.md": "# Clean\n",
    });
    expect(await findPlaceholders(root)).toEqual([
      { file: "kit/construct-placeholder.json", kind: "manifest" },
      { file: "kit/files/a.md", kind: "marker" },
      { file: "kit/files/b.mjs", kind: "marker" },
    ]);
    const result = await guard(root);
    expect(result.code).toBe(1);
    expect(result.output).toContain("Release blocked");
    expect(result.output).toContain("kit: 2 file(s) with a construct-placeholder marker, manifest kit/construct-placeholder.json");
  });

  it("fails while a landing-page template's media names no commit to download from", async () => {
    const root = await templates({ "ui.a/media.lock.json": '{"base":null}', "ui.b/media.lock.json": '{"base":"https://example.com/b/"}', "ui.catalog/x.md": "x" });
    const result = await guard(root);
    expect(result.code).toBe(1);
    expect(result.output).toContain("the media of ui.a names no commit");
  });

  it("blocks a release today: foundation.design ships placeholder content", async () => {
    const found: Array<{ file: string; kind: string }> = await findPlaceholders(path.resolve("templates"));
    expect(found.some((item) => item.kind === "manifest" && item.file === "foundation.design/construct-placeholder.json")).toBe(true);
    expect(found.filter((item) => item.kind === "marker").length).toBeGreaterThan(100);
    expect(new Set(found.map((item) => item.file.split("/")[0]))).toEqual(new Set(["foundation.design"]));
  });

  it("runs before publishing and stays out of npm test and npm run check", async () => {
    const cli = JSON.parse(await readFile(path.resolve("package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(cli.scripts["release:check-placeholders"]).toBe("node scripts/release/check-placeholders.mjs");
    expect(cli.scripts.prepublishOnly).toMatch(/^npm run release:check-placeholders && /);
    expect(cli.scripts.test).not.toContain("placeholders");
    expect(cli.scripts.check).not.toContain("placeholders");
    const workflow = await readFile(path.resolve("../.github/workflows/publish-cli.yml"), "utf8");
    expect(workflow.indexOf("release:check-placeholders")).toBeGreaterThan(-1);
    expect(workflow.indexOf("release:check-placeholders")).toBeLessThan(workflow.indexOf("npm publish"));
    expect(await readFile(path.resolve("../RELEASING.md"), "utf8")).toContain("npm run release:check-placeholders");
  });
});
