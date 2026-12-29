import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import Ajv from "ajv";
import { afterAll, describe, expect, it } from "vitest";
import { FEATURE_STACKS, FEATURES, REFERENCE_FEATURES } from "../../src/cli/catalog";
import { FEATURE_FLAGS } from "../../src/cli/command";
import { FeatureResult, stacksFor, writeFeature } from "../../src/cli/feature";
import { buildCommandSchema } from "../../src/cli/outputSchemas";
import { listFiles } from "../../src/cli/project";
import { runCli } from "../../src/cli/run";
import { createMcpServer } from "../../src/mcp/server";
import { cleanupScratch, scratch } from "../lifecycle/helpers";

/*
 * praxiflow feature: one Praxis feature for a project Praxis did not generate.
 * The projects here are the smallest ones each case needs; none is a Praxis project.
 */

const templates = path.resolve(__dirname, "../../templates");
const validate = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true })
  .compile(buildCommandSchema("feature"));

afterAll(cleanupScratch);

/** A project of somebody else's: a package.json with these dependencies, and these files. */
async function foreign(dependencies: string[], files: Record<string, string> = {}, manifest: Record<string, unknown> = {}): Promise<string> {
  const root = await scratch();
  const all: Record<string, string> = {
    "package.json": JSON.stringify({ name: "acme", dependencies: Object.fromEntries(dependencies.map((name) => [name, "1.0.0"])), ...manifest }),
    ...files,
  };
  for (const [file, contents] of Object.entries(all)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), contents);
  }
  return root;
}

const read = (root: string, file: string) => readFile(path.join(root, file), "utf8");
const template = (file: string) => readFile(path.join(templates, file), "utf8");
const code = (result: FeatureResult, file: string) => result.steps.filter((step) => step.file === file).map((step) => step.code).join("\n");

/** Runs the command with --json; a failure gives its document and exit code. */
async function cli(args: string[]): Promise<{ data: any; exitCode: number }> {
  let printed = "";
  const exitCode = await runCli(["feature", ...args, "--json"], { create: async () => undefined, write: (text) => { printed += text; } })
    .then(() => 0, (error: { exitCode: number }) => error.exitCode);
  const data = JSON.parse(printed);
  expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  return { data, exitCode };
}

describe("praxiflow feature seo", () => {
  const layout = { "app/layout.tsx": "export default function L() {}\n", "tsconfig.json": "{}", "next.config.ts": "export default {};\n" };

  it.each([
    ["next", ["next", "react"], layout, ["app/llms.txt/route.js", "app/robots.js", "app/sitemap.js", "site.json"]],
    ["vite", ["vite", "react"], { "vite.config.js": "", "index.html": "<html></html>" }, ["seo.mjs", "site.json"]],
    ["vite", ["vite", "svelte"], { "vite.config.ts": "", "tsconfig.json": "{}" }, ["seo.d.mts", "seo.mjs", "site.json"]],
    ["vue", ["vite", "vue"], { "vite.config.ts": "", "tsconfig.json": "{}" }, ["seo.d.mts", "seo.mjs", "site.json"]],
    ["astro", ["astro", "vite"], {}, ["seo.mjs", "site.json", "src/components/Seo.astro", "src/pages/[file].js"]],
    ["angular", ["@angular/core"], { "angular.json": "{}" }, ["seo.mjs", "site.json"]],
  ])("finds %s in package.json (%s) and adds only new files", async (framework, dependencies, files, expected) => {
    const root = await foreign(dependencies, files as Record<string, string>);
    const before = await listFiles(root);
    const { data, exitCode } = await cli(["seo", "--project", root]);
    expect(exitCode).toBe(0);
    expect(data).toMatchObject({ ok: true, feature: "seo", reference: false, framework, out: root, files: expected, skipped: [] });
    expect(await listFiles(root)).toEqual([...before, ...expected].sort());
    for (const [file, contents] of Object.entries(files)) expect(await read(root, file)).toBe(contents);
    // The public address is the one thing every framework needs set.
    expect(data.steps.some((step: { do: string }) => /Set \w+_APP_URL to the site's public address/.test(step.do))).toBe(true);
  });

  it("takes every file from the templates", async () => {
    const vite = await foreign(["vite"]);
    await writeFeature({ feature: "seo", project: vite });
    expect(await read(vite, "seo.mjs")).toBe(await template("frontend.vite/files/seo/seo.mjs"));
    const next = await foreign(["next"], layout);
    await writeFeature({ feature: "seo", project: next });
    for (const file of ["robots.js", "sitemap.js", "llms.txt/route.js"]) {
      expect(await read(next, `app/${file}`)).toBe(await template(`frontend.next/files/seo-routes/app/${file}`));
    }
    const astro = await foreign(["astro"]);
    await writeFeature({ feature: "seo", project: astro });
    for (const file of ["src/components/Seo.astro", "src/pages/[file].js"]) {
      expect(await read(astro, file)).toBe(await template(`frontend.astro/files/common/${file}`));
    }
  });

  it("names the site from package.json", async () => {
    const root = await foreign(["vite"], {}, { name: "@acme/shop", description: "Bicycles, \"repaired\"." });
    await writeFeature({ feature: "seo", project: root });
    expect(JSON.parse(await read(root, "site.json"))).toEqual({ name: "@acme/shop", description: "Bicycles, \"repaired\".", pages: [{ path: "/", title: "Home" }] });
    const plain = await foreign(["vite"]);
    await writeFeature({ feature: "seo", project: plain });
    expect(JSON.parse(await read(plain, "site.json")).description).toBe("The official website of acme.");
  });

  it("gives the code for the edits it does not make, from the templates", async () => {
    const next = await writeFeature({ feature: "seo", project: await foreign(["next"], layout) });
    expect(code(next, "next.config.ts")).toContain("env: { SITE_URL: (process.env.NEXT_PUBLIC_APP_URL");
    const steps = code(next, "app/layout.tsx");
    for (const part of ['import site from "../site.json";', "export const metadata: Metadata = {", "canonical", "openGraph", "const jsonLd = ", "<head>", "application/ld+json"]) expect(steps).toContain(part);
    // A rule only Praxis's own ESLint setup has.
    expect(steps).not.toContain("eslint-disable");
    expect(steps).toContain("without a trailing slash (next.config.ts)");
    const vite = await writeFeature({ feature: "seo", project: await foreign(["vite"], { "vite.config.mts": "" }) });
    expect(code(vite, "vite.config.mts")).toContain('import { seo } from "./seo.mjs";');
  });

  it("follows a Next.js src/ folder and JavaScript", async () => {
    const root = await foreign(["next"], { "src/app/layout.js": "", "next.config.js": "" });
    const result = await writeFeature({ feature: "seo", project: root });
    expect(result.files).toEqual(["src/app/llms.txt/route.js", "src/app/robots.js", "src/app/sitemap.js", "src/site.json"]);
    expect(code(result, "src/app/layout.js")).toContain("export const metadata = {");
  });

  it("fits the routes to a static export, Cache Components and a server-rendered Astro site", async () => {
    const isStatic = 'export const dynamic = "force-static";';
    const exported = await foreign(["next"], { ...layout, "next.config.ts": 'export default { output: "export" };\n' });
    await writeFeature({ feature: "seo", project: exported });
    for (const file of ["app/robots.js", "app/sitemap.js", "app/llms.txt/route.js"]) expect((await read(exported, file)).split(isStatic), file).toHaveLength(2);
    // Cache Components refuses that line.
    const cached = await foreign(["next"], { ...layout, "next.config.ts": "export default { cacheComponents: true };\n" });
    await writeFeature({ feature: "seo", project: cached });
    for (const file of ["app/robots.js", "app/sitemap.js", "app/llms.txt/route.js"]) expect(await read(cached, file), file).not.toContain(isStatic);
    const server = await foreign(["astro"], { "astro.config.mjs": 'export default { output: "server" };\n' });
    await writeFeature({ feature: "seo", project: server });
    expect(await read(server, "src/pages/[file].js")).toContain("export const prerender = true;");
  });

  it("reads where ng build writes", async () => {
    const angular = (build: object) => foreign(["@angular/core"], { "angular.json": JSON.stringify({ projects: { shop: { architect: { build } } } }) });
    const build = async (root: string) => code(await writeFeature({ feature: "seo", project: root }), "package.json");
    expect(await build(await angular({ builder: "@angular/build:application" }))).toBe('"build": "ng build && node seo.mjs dist/shop/browser"');
    expect(await build(await angular({ builder: "@angular/build:application", options: { outputPath: { base: "build", browser: "" } } }))).toContain("seo.mjs build\"");
    expect(await build(await angular({ builder: "@angular-devkit/build-angular:browser", options: { outputPath: "dist/old" } }))).toContain("seo.mjs dist/old\"");
  });

  it("never overwrites a file, and says which it left", async () => {
    const mine = { "site.json": "{}", "app/robots.ts": "mine", "public/llms.txt": "mine" };
    const root = await foreign(["next"], { ...layout, ...mine });
    const { data } = await cli(["seo", "--project", root]);
    expect(data.files).toEqual(["app/sitemap.js"]);
    expect(data.skipped).toEqual([
      { path: "site.json", reason: "it exists already" },
      // Two files for one address would fail the Next.js build.
      { path: "app/robots.js", reason: "the project has app/robots.ts, which serves the same address" },
      { path: "app/llms.txt/route.js", reason: "the project has public/llms.txt, which serves the same address" },
    ]);
    for (const [file, contents] of Object.entries(mine)) expect(await read(root, file)).toBe(contents);
    const again = await cli(["seo", "--project", root]);
    expect(again.data).toMatchObject({ files: [], skipped: expect.arrayContaining([{ path: "app/sitemap.js", reason: "it exists already" }]) });
  });

  it("warns about tags index.html has already", async () => {
    const vite = async (head: string) => (await writeFeature({ feature: "seo", project: await foreign(["vite"], { "index.html": head }) })).steps.find((step) => step.file === "index.html")?.do;
    expect(await vite("<title>x</title>")).toBeUndefined();
    expect(await vite('<meta property="og:title" content="x">')).toContain("twice");
    expect(await vite('<link rel="canonical" href="x">')).toContain("leaves a page that has a canonical link");
  });

  it("keeps the site's own robots.txt and asks for the sitemap in it", async () => {
    const step = async (robots: string) => (await writeFeature({ feature: "seo", project: await foreign(["vite"], { "public/robots.txt": robots }) })).steps.find((item) => item.file === "public/robots.txt");
    expect(await step("User-agent: *\nDisallow: /account\n")).toMatchObject({ code: "Sitemap: https://your-domain/sitemap.xml" });
    expect(await step("User-agent: *\nSitemap: https://acme.example/map.xml\n")).toBeUndefined();
  });

  it("writes to a new folder with --out, and nothing to the project", async () => {
    const root = await foreign(["next"], { ...layout, "site.json": "{}" });
    const before = await listFiles(root);
    const out = path.join(await scratch(), "seo");
    const { data } = await cli(["seo", "--project", root, "--out", out]);
    expect(data).toMatchObject({ out, skipped: [], files: expect.arrayContaining(["site.json"]) });
    expect(await listFiles(out)).toEqual(data.files);
    expect(await listFiles(root)).toEqual(before);
    // The folder now holds files.
    expect(await cli(["seo", "--project", root, "--out", out])).toMatchObject({ exitCode: 4, data: { error: { code: "destination_exists" } } });
  });

  it.each([
    ["Nuxt", ["nuxt", "vue"], {}, "uses Nuxt, which is not supported"],
    ["SvelteKit", ["@sveltejs/kit", "vite"], {}, "uses SvelteKit"],
    ["no frontend", ["fastify"], {}, "No supported frontend framework"],
  ])("refuses %s with the valid values", async (_name, dependencies, files, message) => {
    const root = await foreign(dependencies, files);
    const { data, exitCode } = await cli(["seo", "--project", root]);
    expect(exitCode).toBe(2);
    expect(data.error).toMatchObject({ code: "invalid_value", flag: "--framework", validValues: ["next", "vite", "vue", "astro", "angular"] });
    expect(data.error.message).toContain(message);
    expect(await listFiles(root)).toEqual(["package.json"]);
  });

  it("refuses the Pages Router, Angular on a server, and a folder without package.json", async () => {
    const refusal = async (root: string) => (await cli(["seo", "--project", root])).data.error.message;
    expect(await refusal(await foreign(["next"], { "pages/index.js": "" }))).toContain("App Router only");
    expect(await refusal(await foreign(["next"]))).toContain("no app/ or src/app/ folder");
    expect(await refusal(await foreign(["@angular/core"], { "angular.json": '{"projects":{"a":{"architect":{"build":{"options":{"ssr":{"entry":"x"}}}}}}}' }))).toContain("on a server");
    expect(await refusal(await scratch())).toContain("There is no ");
    expect(await refusal(path.join(await scratch(), "missing"))).toContain("is not a folder");
  });

  it("--framework decides when package.json does not", async () => {
    const root = await foreign(["@react-router/dev", "vite"]);
    expect((await cli(["seo", "--project", root, "--framework", "vite"])).data).toMatchObject({ framework: "vite", files: ["seo.mjs", "site.json"] });
  });

  it("writes all of its files or none", async () => {
    // app/llms.txt is a file, so app/llms.txt/route.js cannot be written.
    const root = await foreign(["next"], { ...layout, "app/llms.txt": "mine" });
    await expect(writeFeature({ feature: "seo", project: root })).rejects.toThrow();
    expect(await listFiles(root)).toEqual([...Object.keys(layout), "app/llms.txt", "package.json"].sort());
  });

  it("does not follow a link out of the project", async () => {
    const elsewhere = await scratch();
    const root = await foreign(["astro"]);
    await symlink(elsewhere, path.join(root, "src"));
    await expect(writeFeature({ feature: "seo", project: root })).rejects.toThrow("links to a folder outside");
    expect(await listFiles(elsewhere)).toEqual([]);
    expect(await listFiles(root)).not.toContain("site.json");
  });
});

describe("praxiflow feature design", () => {
  const kit = path.join(templates, "foundation.design/files/skills");

  it("adds the skills as the templates have them, and a DESIGN.md to fill in", async () => {
    const root = await foreign([], { "AGENTS.md": "mine\n" });
    const { data } = await cli(["design", "--project", root]);
    const skills = (await listFiles(kit)).map((file) => `.claude/skills/${file}`);
    expect(data).toMatchObject({ reference: false, files: [...skills, "DESIGN.md"].sort(), skipped: [] });
    for (const file of ["web-design/SKILL.md", "brand/SKILL.md", "web-motion/LICENSE", "threejs/LICENSE"]) {
      expect(await read(root, `.claude/skills/${file}`)).toBe(await readFile(path.join(kit, file), "utf8"));
    }
    const design = await read(root, "DESIGN.md");
    expect(design).toMatch(/^# acme\n\n## Design decisions\n/);
    expect(design).toContain("| Name | acme |");
    expect(design).not.toContain("praxis-feature");
    expect(await read(root, "AGENTS.md")).toBe("mine\n");
  });

  it("works without a package.json, and keeps a skill and a DESIGN.md that are there", async () => {
    const root = await scratch();
    await mkdir(path.join(root, ".claude/skills/brand"), { recursive: true });
    await writeFile(path.join(root, ".claude/skills/brand/SKILL.md"), "mine");
    await writeFile(path.join(root, "DESIGN.md"), "mine");
    const result = await writeFeature({ feature: "design", project: root });
    // Nothing of ours is mixed into a skill somebody wrote.
    expect(await listFiles(path.join(root, ".claude/skills/brand"))).toEqual(["SKILL.md"]);
    expect(await read(root, "DESIGN.md")).toBe("mine");
    expect(result.skipped).toEqual([{ path: ".claude/skills/brand", reason: "it exists already" }, { path: "DESIGN.md", reason: "it exists already" }]);
    expect(result.files).toContain(".claude/skills/web-design/SKILL.md");
    expect(code(result, "DESIGN.md")).toContain("## Design decisions");
  });
});

describe("praxiflow feature <backend feature>", () => {
  const pairs = REFERENCE_FEATURES.flatMap((feature) => stacksFor(feature).map((stack) => [feature, stack] as const));

  it.each(pairs)("%s on %s: reference code and a guide", async (feature, stack) => {
    const out = path.join(await scratch(), "reference");
    const result = await writeFeature({ feature, stack, out });
    expect(result).toMatchObject({ reference: true, stack, out, skipped: [] });
    expect(await listFiles(out)).toEqual(result.files);
    const guide = await read(out, "README.md");
    expect(guide).toContain("This is reference code, not a drop-in.");
    expect(guide).toContain("## How to port it");
    // Every file is named in the guide, and at least one shows the feature.
    const files = result.files.filter((file) => file.startsWith("files/"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(guide).toContain(`\`${file}\``);
    // Praxis's records and agent files describe the temporary project.
    expect(result.files.filter((file) => /praxis\.|AGENTS|ARCHITECTURE|CLAUDE|decisions|_generated|\.github/.test(file))).toEqual([]);
  });

  it("gives only what the feature adds", async () => {
    const out = path.join(await scratch(), "email");
    const { files } = await writeFeature({ feature: "email-tasks", stack: "express", out });
    expect(files).toEqual(expect.arrayContaining(["files/src/platform/mailer.ts", "files/src/platform/queue.ts", "files/package.json", "changes.diff"]));
    // Accounts are another feature.
    expect(files.filter((file) => file.includes("auth"))).toEqual([]);
    expect(await read(out, "changes.diff")).toContain("+SMTP_HOST=localhost");
    expect(await read(out, "README.md")).toContain("It includes what it builds on: `redis-cache`, `background-jobs`.");
    const jwt = await writeFeature({ feature: "jwt-auth", stack: "gin", out: path.join(await scratch(), "jwt") });
    expect(jwt.files).toContain("files/internal/modules/auth/service.go");
  });

  it("gives the same bytes every time", async () => {
    const [first, second] = [path.join(await scratch(), "a"), path.join(await scratch(), "b")];
    const { files } = await writeFeature({ feature: "object-storage", stack: "django", out: first });
    await writeFeature({ feature: "object-storage", stack: "django", out: second });
    for (const file of files) expect(await read(second, file)).toBe(await read(first, file));
  });

  it("needs a stack that has it and a separate empty folder", async () => {
    const out = path.join(await scratch(), "x");
    const noStack = await cli(["jwt-auth", "--out", out]);
    expect(noStack).toMatchObject({ exitCode: 2, data: { error: { code: "invalid_value", flag: "--stack", validValues: ["express", "django", "gin"] } } });
    const refused = await cli(["jwt-auth", "--stack", "convex", "--out", out]);
    expect(refused).toMatchObject({ exitCode: 2, data: { error: { validValues: ["express", "django", "gin"] } } });
    expect(refused.data.error.message).toContain("on Convex use platform auth or Clerk");
    const noOut = await cli(["jwt-auth", "--stack", "express"]);
    expect(noOut).toMatchObject({ exitCode: 2, data: { error: { code: "usage" } } });
    expect(noOut.data.error.message).toContain("--out");
    const full = await foreign([]);
    expect(await cli(["jwt-auth", "--stack", "express", "--out", full])).toMatchObject({ exitCode: 4, data: { error: { code: "destination_exists" } } });
    expect(await listFiles(full)).toEqual(["package.json"]);
  });
});

describe("the command line", () => {
  it.each([
    [[], "usage", "needs a feature"],
    [["seo", "design"], "usage", "takes one feature"],
    [["seo", "--force"], "usage", "takes only --framework"],
    [["seo", "--framework"], "usage", "--framework requires a value"],
    [["design", "--framework", "vue"], "usage", "for praxiflow feature seo only"],
    [["seo", "--stack", "gin"], "usage", "--stack is for the backend features"],
    [["jwt-auth", "--stack", "rails"], "invalid_value", "Valid values: express, django, gin, convex, supabase"],
    [["terraform"], "invalid_value", "Valid values: seo, design, jwt-auth"],
  ])("refuses %j", async (args, code, message) => {
    const { data, exitCode } = await cli(args);
    expect(exitCode).toBe(2);
    expect(data.error.code).toBe(code);
    expect(data.error.message).toContain(message);
  });

  it("prints the files, what it left alone and numbered steps", async () => {
    const root = await foreign(["vite"], { "site.json": "{}" });
    let printed = "";
    await runCli(["feature", "seo", `--project=${root}`], { create: async () => undefined, write: (text) => { printed = text; } });
    expect(printed).toContain(`Added seo for vite: 1 file in ${root}\n  seo.mjs\n`);
    expect(printed).toContain("Left alone:\n  site.json: it exists already\n");
    expect(printed).toMatch(/Now do these:\n1\. site\.json: /);
    expect(printed).toContain('     import { seo } from "./seo.mjs";');
  });
});

describe("the MCP tool feature", () => {
  it("takes the command's inputs and returns its document", async () => {
    const server = createMcpServer();
    const client = new Client({ name: "feature-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const tool = (await client.listTools()).tools.find((item) => item.name === "feature")!;
      const inputs = tool.inputSchema.properties as Record<string, { enum?: string[] }>;
      expect(Object.keys(inputs).sort()).toEqual(["feature", ...Object.keys(FEATURE_FLAGS).filter((flag) => flag !== "--json").map((flag) => flag.slice(2))].sort());
      expect(inputs.feature.enum).toEqual(FEATURES);
      expect(inputs.stack.enum).toEqual(FEATURE_STACKS);
      expect(tool.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });

      const call = async (args: Record<string, unknown>) => {
        const response = await client.callTool({ name: "feature", arguments: args });
        expect(validate(response.structuredContent), JSON.stringify(validate.errors)).toBe(true);
        return { data: response.structuredContent as any, isError: response.isError === true };
      };
      const [a, b] = [await foreign(["vite"], { "site.json": "{}" }), await foreign(["vite"], { "site.json": "{}" })];
      const viaMcp = await call({ feature: "seo", project: a });
      expect(viaMcp.isError).toBe(false);
      expect({ ...viaMcp.data, out: b }).toEqual((await cli(["seo", "--project", b])).data);
      expect(await read(a, "site.json")).toBe("{}");

      const design = await call({ feature: "design", project: a });
      expect(design.data.files).toContain(".claude/skills/web-design/SKILL.md");

      const out = path.join(await scratch(), "reference");
      const reference = await call({ feature: "background-jobs", stack: "supabase", out });
      expect(reference.data).toMatchObject({ reference: true, files: expect.arrayContaining(["README.md"]) });
      const refused = await call({ feature: "background-jobs", stack: "supabase" });
      expect(refused).toMatchObject({ isError: true, data: { ok: false, error: { code: "usage" } } });
    } finally {
      await client.close();
    }
  });
});
