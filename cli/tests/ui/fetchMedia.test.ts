import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { generateProject, installCommands } from "../../src/generator/generate";
import { runDoctor } from "../../src/lifecycle/doctor";

const run = promisify(execFile);
const roots: string[] = [];
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

const media = path.resolve("../web/public/templates-media");
const FILES = { "still.webp": "a still", "film/000.webp": "frame 0", "film/001.webp": "frame 1", "film/a b.webp": "frame 2" };

async function project(base: string | null, files: Record<string, string> = FILES) {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-fetch-media-"));
  roots.push(root);
  await cp(path.resolve("templates/ui.catalog/media/scripts"), path.join(root, "scripts"), { recursive: true });
  await writeFile(path.join(root, "media.lock.json"), JSON.stringify({
    version: 1, template: "page", base,
    files: Object.entries(files).map(([file, text]) => ({ path: file, size: text.length, sha256: createHash("sha256").update(text).digest("hex") })),
  }));
  const environment: NodeJS.ProcessEnv = { ...process.env };
  delete environment.PRAXIS_MEDIA_BASE;
  return {
    root,
    target: path.join(root, "public/templates-media/page"),
    fetch: async (env: Record<string, string> = {}, ...args: string[]) => {
      try {
        const { stdout, stderr } = await run(process.execPath, [path.join(root, "scripts/fetch-media.mjs"), ...args], { env: { ...environment, ...env } });
        return { code: 0, text: stdout + stderr };
      } catch (error) {
        const failed = error as { code: number; stdout: string; stderr: string };
        return { code: failed.code, text: failed.stdout + failed.stderr };
      }
    },
  };
}

async function server(respond: (file: string) => { status?: number; body?: string }) {
  const asked: string[] = [];
  const instance = createServer((request, response) => {
    const file = decodeURIComponent(request.url!.replace("/page/", ""));
    asked.push(file);
    const { status = 200, body = "" } = respond(file);
    response.writeHead(status).end(body);
  });
  await new Promise<void>((resolve) => instance.listen(0, "127.0.0.1", resolve));
  servers.push(instance);
  return { asked, url: `http://127.0.0.1:${(instance.address() as AddressInfo).port}/page/` };
}

describe("a project's scripts/fetch-media.mjs", () => {
  it("downloads what is missing, verified, and does nothing the second time", async () => {
    const remote = await server((file) => ({ body: FILES[file as keyof typeof FILES] }));
    const { fetch, target } = await project(remote.url);
    expect(await fetch()).toEqual({ code: 0, text: "Landing page media: 4 files downloaded (0.0 MB).\n" });
    for (const [file, text] of Object.entries(FILES)) expect(await readFile(path.join(target, file), "utf8")).toBe(text);
    expect(await fetch()).toEqual({ code: 0, text: "" });
    expect(remote.asked).toHaveLength(4);
    await writeFile(path.join(target, "film/000.webp"), "damaged");
    await fetch();
    expect(await readFile(path.join(target, "film/000.webp"), "utf8")).toBe("frame 0");
    expect(remote.asked).toHaveLength(5);
  });

  it("never keeps a file that differs from the lock, and leaves no partial file", async () => {
    const remote = await server(() => ({ body: "something else" }));
    const { fetch, target } = await project(remote.url);
    const { code, text } = await fetch();
    expect(code).toBe(0);
    expect(text).toContain("does not match media.lock.json");
    expect(await readdir(target, { recursive: true }).catch(() => [])).toEqual([]);
  });

  it("says so in one line and exits 0 without a network; --strict exits 1", async () => {
    const { fetch } = await project("http://127.0.0.1:9/page/");
    const { code, text } = await fetch();
    expect(code).toBe(0);
    expect(text.trim().split("\n")).toHaveLength(1);
    expect(text).toContain("4 of 4 files not downloaded");
    expect((await fetch({}, "--strict")).code).toBe(1);
    expect((await (await project(null)).fetch()).text).toContain("names no address");
  });

  it("reads PRAXIS_MEDIA_BASE as a folder or an address", async () => {
    const { fetch, root, target } = await project("http://127.0.0.1:9/page/");
    const mirror = path.join(root, "mirror");
    for (const [file, text] of Object.entries(FILES)) {
      await mkdir(path.dirname(path.join(mirror, "page", file)), { recursive: true });
      await writeFile(path.join(mirror, "page", file), text);
    }
    expect((await fetch({ PRAXIS_MEDIA_BASE: mirror })).text).toContain("4 files downloaded");
    await rm(target, { recursive: true });
    const remote = await server((file) => ({ body: FILES[file as keyof typeof FILES] }));
    expect((await fetch({ PRAXIS_MEDIA_BASE: remote.url.replace("/page/", "/") })).text).toContain("4 files downloaded");
  });
});

describe("a project with a landing-page template", () => {
  async function generate(edit: (config: ReturnType<typeof quickConfig>) => void) {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "praxis-media-project-"));
    roots.push(cwd);
    const config = quickConfig("site");
    config.installDependencies = false;
    config.initializeGit = false;
    config.frontend!.ui = { mode: "template", style: "omni" };
    edit(config);
    return generateProject(validateConfig(config), { cwd });
  }
  const frontendOnly = (framework: "next" | "vite" | "vue" | "astro" | "angular") => generate((config) => {
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    config.frontend!.framework = framework;
  });

  it.each(["next", "vite", "vue", "astro", "angular"] as const)("%s: dev and build fetch the film first, and Git ignores exactly what they download", async (framework) => {
    const root = await frontendOnly(framework);
    const { scripts } = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    for (const name of framework === "angular" ? ["dev", "build", "start"] : ["dev", "build"]) {
      expect(scripts[name], name).toMatch(/^node scripts\/fetch-media\.mjs && (?!node scripts)/);
    }
    expect(scripts.media).toBe("node scripts/fetch-media.mjs");
    const lock = JSON.parse(await readFile(path.join(root, "media.lock.json"), "utf8")) as { files: Array<{ path: string; essential?: true }> };
    await run("git", ["init", "-q"], { cwd: root });
    const paths = lock.files.map((file) => `public/templates-media/omni/${file.path}`);
    const { stdout } = await run("git", ["check-ignore", ...paths], { cwd: root });
    expect(stdout.trim().split("\n")).toEqual(lock.files.filter((file) => !file.essential).map((file) => `public/templates-media/omni/${file.path}`));
    // Generation itself wrote only the stills.
    const written = (await readdir(path.join(root, "public/templates-media/omni"), { recursive: true })).sort();
    expect(written).toEqual(lock.files.filter((file) => file.essential).map((file) => file.path).sort());
  });

  it("downloads after the install, beside the frontend in a full-stack project", async () => {
    const config = quickConfig("site");
    expect(installCommands(config).map((step) => step.args.join(" "))).not.toContain("scripts/fetch-media.mjs");
    config.frontend!.ui = { mode: "template", style: "omni" };
    expect(installCommands(config).at(-1)).toMatchObject({ command: "node", args: ["scripts/fetch-media.mjs"], cwd: "frontend", skipFlag: "--no-install" });
    const root = await generate(() => undefined);
    const { scripts } = JSON.parse(await readFile(path.join(root, "frontend/package.json"), "utf8"));
    expect(scripts.build).toMatch(/^node scripts\/fetch-media\.mjs && /);
    expect(await readFile(path.join(root, "frontend/.gitignore"), "utf8")).toContain("/public/templates-media/omni/film/\n");
  });

  it("doctor notes a film that is not there, accepts one that is, and warns about a changed file", async () => {
    const root = await frontendOnly("vite");
    const codes = async () => (await runDoctor({ cwd: root })).findings.filter((finding) => finding.severity !== "info" || finding.code.startsWith("media")).map((finding) => finding.code);
    expect(await codes()).toEqual(["media-missing"]);
    await run(process.execPath, ["scripts/fetch-media.mjs"], { cwd: root, env: { ...process.env, PRAXIS_MEDIA_BASE: media } });
    expect(await codes()).toEqual([]);
    await writeFile(path.join(root, "public/templates-media/omni/film/000.webp"), "mine");
    expect(await codes()).toEqual(["media-changed"]);
    await rm(path.join(root, "public/templates-media/omni/iris.webp"));
    expect(await codes()).toContain("file-missing");
    const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    manifest.scripts.build = "vite build";
    await writeFile(path.join(root, "package.json"), JSON.stringify(manifest, null, 2));
    expect(await codes()).toContain("script-missing");
  });
});
