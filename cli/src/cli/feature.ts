import { existsSync, readFileSync } from "node:fs";
import { mkdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Capability, resolveCapabilities, SERVERLESS_PLATFORMS, ServerlessPlatform, serverlessRefusal } from "../config/capabilities";
import { praxisVersion } from "../config/record";
import type { PraxisConfig } from "../config/schema";
import { UnsupportedValueError, unsupportedValue } from "../config/suggest";
import { FRONTEND_FRAMEWORKS_V4, FrontendFrameworkV4, FrontendLanguage } from "../config/v4";
import { composeFoundation } from "../lifecycle/project";
import { unifiedDiff } from "../lifecycle/textDiff";
import type { Tree, TreeFile } from "../lifecycle/tree";
import { configToCommand } from "../workflow/summary";
import { AnswerFlags, applyAnswers, InvalidFlagValueError } from "./answers";
import { CAPABILITY_DETAILS, FEATURE_STACKS, featureDescription, FEATURES, FeatureStack, REFERENCE_FEATURES } from "./catalog";
import { assertEmptyFolder, prepareConfig } from "./project";
import { UsageError } from "./terminal";

/*
 * praxiflow feature <name>: one Praxis feature for a project Praxis did not
 * generate. Every file comes from a project composed in a temporary folder with
 * today's templates, so nothing here repeats what a template says. It adds
 * files and never changes one: what has to be edited in the project's own files
 * is returned as steps.
 */

export interface FeatureRequest {
  feature: string;
  /** seo only; read from package.json without it. */
  framework?: FrontendFrameworkV4;
  /** Backend features only, where it is required. */
  stack?: FeatureStack;
  /** The existing project's folder. */
  project?: string;
  /** A new or empty folder to write to instead; required for backend features. */
  out?: string;
}

export interface FeatureStep {
  /** The project's own file to change, when the step is about one. */
  file?: string;
  do: string;
  code?: string;
}

export interface FeatureResult {
  ok: true;
  feature: string;
  /** True for a backend feature: code to read and port, not to drop in. */
  reference: boolean;
  framework?: FrontendFrameworkV4;
  stack?: FeatureStack;
  /** The folder the files were written to. */
  out: string;
  files: string[];
  /** Files, or a whole skill folder, left out because the project has them (or the same thing under another name). */
  skipped: Array<{ path: string; reason: string }>;
  steps: FeatureStep[];
}

/** The name the temporary project is composed with, replaced where it shows. */
const PLACEHOLDER = "praxis-feature";
const REFERENCE_PROJECT = "reference-project";
const SKILLS = ".claude/skills";

export function parseFeature(value: string): string {
  if (FEATURES.includes(value)) return value;
  throw new InvalidFlagValueError("<feature>", unsupportedValue("feature is unsupported", value, FEATURES));
}

export async function writeFeature(request: FeatureRequest, cwd: string = process.cwd()): Promise<FeatureResult> {
  const feature = parseFeature(request.feature);
  const project = path.resolve(cwd, request.project ?? ".");
  const out = request.out === undefined ? undefined : path.resolve(cwd, request.out);
  if (request.framework && feature !== "seo") throw new UsageError("--framework is for praxiflow feature seo only.");
  if (request.stack && !isReference(feature)) throw new UsageError(`--stack is for the backend features, not ${feature}.`);
  if (!(await stat(project).catch(() => undefined))?.isDirectory()) throw new UsageError(`${project} is not a folder. Give the project's folder with --project.`);
  if (out !== undefined) await assertEmptyFolder(out);

  if (isReference(feature)) {
    if (request.stack === undefined) {
      throw new InvalidFlagValueError("--stack", unsupportedValue(`praxiflow feature ${feature} needs --stack`, undefined, stacksFor(feature)));
    }
    if (out === undefined) {
      throw new UsageError(`praxiflow feature ${feature} writes reference code to read and port, not files for your project, so it needs --out <a new or empty folder>.`);
    }
    const { files, steps } = await reference(feature, request.stack);
    return { ok: true, feature, reference: true, stack: request.stack, out, files: await writeNew(out, files), skipped: [], steps };
  }

  const root = out ?? project;
  const manifest = readManifest(project);
  const plan = feature === "seo" ? await seo(project, manifest, request.framework) : await design(project, manifest);
  // A new folder has none of the project's files, so there is nothing to skip there.
  const skipped = out === undefined ? plan.skipped : [];
  for (const item of skipped) {
    for (const file of plan.files.keys()) if (file === item.path || file.startsWith(`${item.path}/`)) plan.files.delete(file);
  }
  return {
    ok: true,
    feature,
    reference: false,
    ...(plan.framework ? { framework: plan.framework } : {}),
    out: root,
    files: await writeNew(root, plan.files),
    skipped,
    steps: plan.steps,
  };
}

/** The result as text, for a person or an agent without --json. */
export function formatFeature(result: FeatureResult): string {
  const lines = [
    result.reference
      ? `Reference code for ${result.feature} on ${result.stack}, not a drop-in: ${result.out}`
      : `Added ${result.feature}${result.framework ? ` for ${result.framework}` : ""}: ${result.files.length} file${result.files.length === 1 ? "" : "s"} in ${result.out}`,
    ...result.files.map((file) => `  ${file}`),
  ];
  if (result.skipped.length) {
    lines.push("", "Left alone:", ...result.skipped.map((item) => `  ${item.path}: ${item.reason}`));
  }
  lines.push("", "Now do these:");
  result.steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step.file ? `${step.file}: ` : ""}${step.do}`);
    if (step.code) lines.push(...step.code.split("\n").map((line) => (line ? `     ${line}` : "")));
  });
  return lines.join("\n");
}

interface Plan {
  framework?: FrontendFrameworkV4;
  files: Map<string, TreeFile>;
  skipped: Array<{ path: string; reason: string }>;
  steps: FeatureStep[];
}

/* -------------------------------------------------------------- the project */

interface Manifest {
  name?: string;
  description?: string;
  dependencies: ReadonlySet<string>;
}

function readManifest(project: string): Manifest | undefined {
  const file = path.join(project, "package.json");
  if (!existsSync(file)) return undefined;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  } catch (error) {
    throw new UsageError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
  const text = (key: string) => (typeof parsed[key] === "string" && parsed[key].trim() ? parsed[key].trim() : undefined);
  return {
    name: text("name"),
    description: text("description"),
    dependencies: new Set(["dependencies", "devDependencies"].flatMap((key) => Object.keys((parsed[key] ?? {}) as object))),
  };
}

/** Frameworks built on Vite, Vue or React that need their own files, by package. */
const UNSUPPORTED: Readonly<Record<string, string>> = {
  nuxt: "Nuxt",
  "@sveltejs/kit": "SvelteKit",
  "@remix-run/react": "Remix",
  "@react-router/dev": "React Router's framework mode",
  "@tanstack/react-start": "TanStack Start",
  "@solidjs/start": "SolidStart",
  gatsby: "Gatsby",
  "@docusaurus/core": "Docusaurus",
  vitepress: "VitePress",
  expo: "Expo",
  "react-scripts": "Create React App",
  "@vue/cli-service": "Vue CLI",
};

function detectFramework(project: string, manifest: Manifest | undefined): FrontendFrameworkV4 {
  const fail = (problem: string) => new InvalidFlagValueError("--framework", new UnsupportedValueError(
    `${problem} The seo feature has files for Next.js, Vite, Vue, Astro and Angular: give the frontend's folder with --project, or the framework with --framework.`,
    undefined, FRONTEND_FRAMEWORKS_V4, undefined,
  ));
  const file = path.join(project, "package.json");
  if (!manifest) throw fail(`There is no ${file} to read the framework from.`);
  const has = (name: string) => manifest.dependencies.has(name);
  const other = Object.keys(UNSUPPORTED).find(has);
  if (other) throw fail(`${file} uses ${UNSUPPORTED[other]}, which is not supported.`);
  if (has("next")) return "next";
  if (has("astro")) return "astro";
  if (has("@angular/core")) return "angular";
  if (has("vite")) return has("vue") ? "vue" : "vite";
  throw fail(`No supported frontend framework is in ${file}.`);
}

/** The composed starter project the frontend features take their files from. */
async function frontendTree(framework: FrontendFrameworkV4, language: FrontendLanguage): Promise<Tree> {
  return (await composed({ type: "frontend", framework, language }, PLACEHOLDER)).tree;
}

async function composed(answers: AnswerFlags, name: string): Promise<{ config: PraxisConfig; tree: Tree }> {
  const { config } = await prepareConfig(applyAnswers(answers), { name });
  const foundation = await composeFoundation(config);
  await foundation.dispose();
  return { config, tree: foundation.tree };
}

function fromTree(tree: Tree, file: string): TreeFile {
  const found = tree.get(file);
  if (!found) throw new Error(`The templates no longer write ${file}.`);
  return found;
}

const text = (tree: Tree, file: string): string => fromTree(tree, file).contents.toString("utf8");
const textFile = (contents: string): TreeFile => ({ contents: Buffer.from(contents), executable: false });

/** The part of a template file a step quotes. Fails, rather than quote nothing, when the template changed. */
function quote(tree: Tree, file: string, pattern: RegExp): string {
  const found = pattern.exec(text(tree, file))?.[0];
  if (!found) throw new Error(`The seo feature no longer finds its lines in ${file}.`);
  const lines = found.trimEnd().split("\n").filter((line) => !line.includes("eslint-disable"));
  const indent = Math.min(...lines.filter(Boolean).map((line) => /^ */.exec(line)![0].length));
  return lines.map((line) => line.slice(indent)).join("\n");
}

/* --------------------------------------------------------------------- seo */

const PUBLIC_URL_KEY: Readonly<Record<FrontendFrameworkV4, string>> = {
  next: "NEXT_PUBLIC_APP_URL",
  vite: "VITE_APP_URL",
  vue: "VITE_APP_URL",
  astro: "PUBLIC_APP_URL",
  angular: "PUBLIC_APP_URL",
};

/** The files each framework gets. For Next.js they are relative to the folder app/ is in. */
const SEO_FILES: Readonly<Record<FrontendFrameworkV4, readonly string[]>> = {
  next: ["site.json", "app/robots.js", "app/sitemap.js", "app/llms.txt/route.js"],
  vite: ["site.json", "seo.mjs"],
  vue: ["site.json", "seo.mjs"],
  astro: ["site.json", "seo.mjs", "src/components/Seo.astro", "src/pages/[file].js"],
  angular: ["site.json", "seo.mjs"],
};

/** Where each framework keeps the settings the files depend on. */
const SETTINGS: Readonly<Partial<Record<FrontendFrameworkV4, readonly string[]>>> = {
  next: ["next.config.ts", "next.config.mjs", "next.config.js"],
  astro: ["astro.config.mjs", "astro.config.ts", "astro.config.mts", "astro.config.js"],
  angular: ["angular.json"],
};

/** Types for a TypeScript vite.config, which cannot read them from seo.mjs. Praxis's own vite.config is JavaScript. */
const SEO_TYPES = `import type { Plugin } from "vite";

export function seo(options?: { envKey?: string; fallback?: string }): Plugin;
`;

async function seo(project: string, manifest: Manifest | undefined, requested: FrontendFrameworkV4 | undefined): Promise<Plan> {
  const framework = requested ?? detectFramework(project, manifest);
  const typescript = framework === "angular" || !manifest || existsSync(path.join(project, "tsconfig.json"));
  const tree = await frontendTree(framework, typescript ? "typescript" : "javascript");
  const base = framework === "next" ? nextBase(project, manifest) : "";

  const settingsFile = SETTINGS[framework]?.find((file) => existsSync(path.join(project, file)));
  const settings = settingsFile ? readFileSync(path.join(project, settingsFile), "utf8") : "";
  if (framework === "angular" && /"ssr":\s*(?!false)/.test(settings)) {
    throw new UsageError(`${project} renders Angular on a server (ssr in angular.json). The seo feature supports apps built to one index.html only.`);
  }

  const files = new Map<string, TreeFile>();
  for (const file of SEO_FILES[framework]) files.set(base + file, textFile(fitted(framework, file, text(tree, file), settings)));
  const site = JSON.parse(text(tree, "site.json")) as { name: string; description: string };
  const name = manifest?.name ?? path.basename(project);
  site.name = name;
  site.description = manifest?.description ?? site.description.split(PLACEHOLDER).join(name);
  files.set(`${base}site.json`, textFile(`${JSON.stringify(site, null, 2)}\n`));
  const viteConfig = ["ts", "mts", "js", "mjs", "cts", "cjs"].map((extension) => `vite.config.${extension}`).find((file) => existsSync(path.join(project, file)));
  if ((framework === "vite" || framework === "vue") && (viteConfig ? /ts$/.test(viteConfig) : typescript)) files.set("seo.d.mts", textFile(SEO_TYPES));

  const skipped = [...files.keys()].flatMap((file) => {
    const existing = [file, ...sameThing(framework, file)].find((candidate) => existsSync(path.join(project, candidate)));
    if (!existing) return [];
    return [{ path: file, reason: existing === file ? "it exists already" : `the project has ${existing}, which serves the same address` }];
  });
  return { framework, files, skipped, steps: seoSteps(framework, project, tree, base, settings, settingsFile ?? viteConfig ?? SETTINGS[framework]?.[0] ?? `vite.config.${typescript ? "ts" : "js"}`) };
}

/** A template file with the one line some project settings need added or taken out. */
function fitted(framework: FrontendFrameworkV4, file: string, contents: string, settings: string): string {
  const isStatic = 'export const dynamic = "force-static";\n';
  if (framework === "next") {
    // Cache Components refuses the line, and writes the route at build time without it.
    if (/cacheComponents:\s*true/.test(settings)) return contents.replace(`${isStatic}\n`, "");
    // A static export needs it on every route.
    if (/output:\s*["'`]export["'`]/.test(settings) && file.endsWith(".js") && !contents.includes(isStatic)) return `${contents}\n${isStatic}`;
  }
  // On a server-rendered Astro site, routes are written at build time only when they say so.
  if (framework === "astro" && file.endsWith("[file].js") && /output:\s*["'`]server["'`]/.test(settings)) return `${contents}\nexport const prerender = true;\n`;
  return contents;
}

/** "" or "src/": where app/ is. */
function nextBase(project: string, manifest: Manifest | undefined): string {
  for (const base of ["", "src/"]) if (existsSync(path.join(project, base, "app"))) return base;
  const pages = ["pages", "src/pages"].find((folder) => existsSync(path.join(project, folder)));
  if (pages) throw new UsageError(`${project} uses the Pages Router (${pages}/). The seo feature supports the App Router only.`);
  if (manifest) throw new UsageError(`${project} has no app/ or src/app/ folder. Give the Next.js project's folder with --project.`);
  return "";
}

/** Other files that already answer the address a Next.js or Astro route would. */
function sameThing(framework: FrontendFrameworkV4, file: string): string[] {
  if (framework === "astro" && file.endsWith("[file].js")) return [file.replace(/js$/, "ts")];
  if (framework !== "next") return [];
  const route = /^(.*app\/)(robots|sitemap)\.js$/.exec(file);
  if (route) {
    const [, app, name] = route;
    const fixed = name === "robots" ? "txt" : "xml";
    return [`${app}${name}.ts`, `${app}${name}.${fixed}`, `${app}${name}.${fixed}/route.ts`, `${app}${name}.${fixed}/route.js`, `public/${name}.${fixed}`];
  }
  return file.endsWith("llms.txt/route.js") ? [file.replace(/js$/, "ts"), "public/llms.txt"] : [];
}

function seoSteps(framework: FrontendFrameworkV4, project: string, tree: Tree, base: string, settings: string, config: string): FeatureStep[] {
  const steps: FeatureStep[] = [{
    file: `${base}site.json`,
    do: "Set the real name and description, and list every public page under pages as { \"path\": \"/pricing\", \"title\": \"Pricing\" }. Leave private and utility pages out.",
  }];

  if (framework === "next") {
    const layout = ["tsx", "jsx", "js"].map((extension) => `${base}app/layout.${extension}`).find((file) => existsSync(path.join(project, file))) ?? `${base}app/layout.tsx`;
    const ours = tree.has("app/layout.tsx") ? "app/layout.tsx" : "app/layout.jsx";
    const code = quote(tree, ours, /^\/\/ The public address[\s\S]*?(?=^export default)/m).replace("next.config.mjs", config);
    steps.push(
      { file: config, do: "Add this to the configuration object; merge it with an env it already has.", code: quote(tree, "next.config.mjs", /^ *\/\/ The public address[\s\S]*?^ *env: .*$/m) },
      { file: layout, do: "Add this above the component. Merge it with a metadata export that is there already: keep a title and description written for this site, and replace a starter's default ones.", code: `${quote(tree, ours, /^import site .*$/m)}\n\n${code}` },
      { file: layout, do: "Put this inside <html>, before <body>.", code: quote(tree, ours, /^ *<head>[\s\S]*?<\/head>$/m) },
    );
  } else if (framework === "vite" || framework === "vue") {
    steps.push({
      file: config,
      do: "Import the plugin and add seo() to plugins, before the ones that are there.",
      code: `${quote(tree, framework === "vue" ? "vite.config.mjs" : "vite.config.js", /^import \{ seo \}.*$/m)}\n\nplugins: [seo(), /* the plugins you have */],`,
    });
    const index = path.join(project, "index.html");
    const page = existsSync(index) ? readFileSync(index, "utf8") : "";
    if (page.includes('rel="canonical"')) {
      steps.push({ file: "index.html", do: "Remove its canonical link and its Open Graph, Twitter card and JSON-LD tags: seo() leaves a page that has a canonical link as it is." });
    } else if (/property="og:|name="twitter:|application\/ld\+json/.test(page)) {
      steps.push({ file: "index.html", do: "Remove its Open Graph, Twitter card and JSON-LD tags, or the page will have them twice: seo() adds them." });
    }
  } else if (framework === "astro") {
    steps.push({
      file: existsSync(path.join(project, "src/layouts")) ? "src/layouts/" : "src/pages/",
      do: "In the <head> of every public page (usually one layout), import the component and add it. Remove the description, canonical, Open Graph and Twitter card tags it replaces, and keep <title>. Pass description=\"...\" for a page with its own.",
      code: 'import Seo from "../components/Seo.astro"; // between the --- lines\n\n<Seo />',
    });
  } else {
    steps.push({
      file: "package.json",
      do: "Run seo.mjs on the build output after ng build, in the build script (keep the options you pass to ng build).",
      code: quote(tree, "package.json", /"build": ".*"/).replace("dist/app/browser", angularOutput(settings)),
    });
  }

  const robots = path.join(project, "public/robots.txt");
  if (existsSync(robots) && !/^sitemap:/im.test(readFileSync(robots, "utf8"))) {
    steps.push({ file: "public/robots.txt", do: "The site keeps this file of its own. Add the sitemap's address to it.", code: "Sitemap: https://your-domain/sitemap.xml" });
  }
  steps.push(
    { do: `Set ${PUBLIC_URL_KEY[framework]} to the site's public address (https://your-domain) in .env and in the host's build settings. Without it the files name the local address.` },
    { do: "Build, then read the built page's source, /robots.txt, /sitemap.xml and /llms.txt. These are the technical basics; no ranking or citation is promised." },
  );
  return steps;
}

/** The folder ng build writes index.html to. */
function angularOutput(source: string): string {
  try {
    const { projects } = JSON.parse(source) as { projects: Record<string, { architect?: { build?: { builder?: string; options?: { outputPath?: string | { base: string; browser?: string } } } } }> };
    const [name, { architect }] = Object.entries(projects).find(([, project]) => project.architect?.build)!;
    const output = architect!.build!.options?.outputPath ?? `dist/${name}`;
    if (typeof output === "object") return path.posix.join(output.base, output.browser ?? "browser");
    return architect!.build!.builder?.endsWith(":application") ? path.posix.join(output, "browser") : output;
  } catch {
    return "dist/<project>/browser";
  }
}

/* ------------------------------------------------------------------ design */

async function design(project: string, manifest: Manifest | undefined): Promise<Plan> {
  const tree = await frontendTree("next", "typescript");
  const files = new Map<string, TreeFile>();
  for (const [file, skill] of tree) if (file.startsWith(`${SKILLS}/`)) files.set(file, skill);
  const name = manifest?.name ?? path.basename(project);
  const decisions = quote(tree, "DESIGN.md", /^## Design decisions\n[\s\S]*?(?=^## Overview$)/m).split(PLACEHOLDER).join(name);
  files.set("DESIGN.md", textFile(`# ${name}\n\n${decisions}\n`));

  // A skill folder of the same name is somebody's skill: none of ours goes into it.
  const folders = new Set([...files.keys()].filter((file) => file.startsWith(`${SKILLS}/`)).map((file) => file.split("/").slice(0, 3).join("/")));
  const skipped = [...folders].filter((folder) => existsSync(path.join(project, folder))).map((folder) => ({ path: folder, reason: "it exists already" }));
  const hasDesign = existsSync(path.join(project, "DESIGN.md"));
  if (hasDesign) skipped.push({ path: "DESIGN.md", reason: "it exists already" });

  return {
    files,
    skipped,
    steps: [
      hasDesign
        ? { file: "DESIGN.md", do: "The skills read and update a \"Design decisions\" section here. Add this one if the file has none.", code: decisions }
        : { file: "DESIGN.md", do: "Fill in what is already decided, from the site's own CSS and copy, and leave the rest open. The skills call its front matter the tokens: add the site's colours, type and spacing there." },
      { file: "AGENTS.md or CLAUDE.md", do: `Say: before UI work, read DESIGN.md and ${SKILLS}/web-design/SKILL.md. Claude Code finds the skills by itself; other agents need the path.` },
      { do: "The skills were written for projects Praxis generates. Where one names a Praxis file, class or command this project does not have (theme.css, type-* classes, praxiflow verify), use this project's own." },
    ],
  };
}

/* --------------------------------------------------------------- reference */

function isReference(feature: string): feature is Capability {
  return (REFERENCE_FEATURES as readonly string[]).includes(feature);
}

const isPlatform = (stack: FeatureStack): stack is ServerlessPlatform => (SERVERLESS_PLATFORMS as readonly string[]).includes(stack);

/** The stacks that have the feature. */
export function stacksFor(feature: Capability): FeatureStack[] {
  return FEATURE_STACKS.filter((stack) => !isPlatform(stack) || !serverlessRefusal(feature, stack));
}

/** Praxis's records, agent files, CI and generated types describe the temporary project, not the feature. */
const NOT_REFERENCE = /^\.github\/|(^|\/)(AGENTS|ARCHITECTURE|CLAUDE|README)\.md$|^praxis\.|^docs\/decisions\/|(^|\/)_generated\/|^NOTICE$/;

/** What a feature adds to and changes in a Praxis backend: the project with it, compared to the same one without. */
async function reference(feature: Capability, stack: FeatureStack): Promise<{ files: Map<string, TreeFile>; steps: FeatureStep[] }> {
  if (isPlatform(stack) && serverlessRefusal(feature, stack)) {
    throw new InvalidFlagValueError("--stack", new UnsupportedValueError(
      `${feature} has no ${stack} code: ${serverlessRefusal(feature, stack)}`, undefined, stacksFor(feature), undefined,
    ));
  }
  const needsAccounts = resolveCapabilities([feature]).includes("jwt-auth");
  const answers = (capabilities: string[], auth: string): AnswerFlags => (isPlatform(stack)
    ? { type: "backend", architecture: "serverless", platform: stack, capabilities }
    : { type: "backend", architecture: "server", stack, auth, capabilities });
  const { tree: before } = await composed(answers(["none"], "none"), REFERENCE_PROJECT);
  const { config, tree: after } = await composed(answers([feature], needsAccounts ? "jwt" : "none"), REFERENCE_PROJECT);

  const files = new Map<string, TreeFile>();
  const added: string[] = [];
  const changed: string[] = [];
  let diff = "";
  for (const [file, written] of [...after].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const { contents } = written;
    const old = before.get(file)?.contents;
    if (NOT_REFERENCE.test(file) || old?.equals(contents)) continue;
    files.set(`files/${file}`, written);
    if (old) {
      changed.push(file);
      diff += unifiedDiff(old.toString("utf8"), contents.toString("utf8"), { before: `a/${file}`, after: `b/${file}` });
    } else added.push(file);
  }
  if (diff) files.set("changes.diff", textFile(diff));

  const extra = resolveCapabilities([feature], (implied) => !isPlatform(stack) || !serverlessRefusal(implied, stack)).filter((item) => item !== feature);
  const steps: FeatureStep[] = [
    { file: "README.md", do: "Read this first, then every file in files/. This is reference code: it imports modules, settings and helpers of a Praxis project that yours does not have." },
    { do: "Find what your project uses for the same jobs: routing, configuration, errors, logging, database access and migrations, background work, tests. Keep those, and list what is missing before writing code." },
    { do: "Port one piece at a time, in your project's own folders and style: settings, then schema and migrations, then the service code, then routes or handlers, then start-up and shutdown." },
    ...(diff ? [{ file: "changes.diff", do: "Shows the lines the feature needs in files every Praxis project has: packages, settings, environment variables and wiring. Make the same changes by hand; do not apply it as a patch." }] : []),
    { do: "Keep the parts that make it safe: input limits, timeouts, retries, token and secret handling, and the checks before a write. If you drop one, say so." },
    { do: "Port the tests with the code, run your project's own checks, then delete this folder." },
  ];
  const command = `${configToCommand(config, `npx praxiflow@${praxisVersion()}`)} --no-install --no-git`;
  const list = (title: string, items: string[]) => (items.length ? ["", `## ${title}`, "", ...items.map((item) => `- \`files/${item}\``)] : []);
  files.set("README.md", textFile([
    `# ${CAPABILITY_DETAILS[feature][0]} on ${stack}: reference code`,
    "",
    `**This is reference code, not a drop-in.** It is what \`praxiflow ${praxisVersion()}\` writes for \`${feature}\` in a project it generates on ${stack}. It will not run as it is: it expects that project's folders, settings and helpers. Read it, then write the same thing the way your project does.`,
    // The catalog describes the server version; a platform does the same with its own service.
    ...(isPlatform(stack) ? [] : ["", featureDescription(feature)]),
    ...(extra.length ? ["", `It includes what it builds on: ${extra.map((item) => `\`${item}\``).join(", ")}.`] : []),
    ...list("New files", added),
    ...(changed.length
      ? [...list("Files it changes", changed), "", "Each is here in full, with the feature in place. `changes.diff` has only the lines that differ from the same project without it."]
      : []),
    "",
    "## How to port it",
    "",
    ...steps.slice(1).map((step, index) => `${index + 1}. ${step.file ? `\`${step.file}\`: ` : ""}${step.do}`),
    "",
    "## What is not here",
    "",
    "A file that these import and that is not in the lists above belongs to the Praxis project itself. To read it, generate that project in another temporary folder:",
    "",
    "```bash",
    command,
    "```",
    "",
    "The code is yours to use and change, as with every file Praxis writes. Praxis does not check or update a port.",
    "",
  ].join("\n")));
  return { files, steps };
}

/* ----------------------------------------------------------------- writing */

/** Writes files that must not exist, or none of them. Returns their paths, sorted. */
async function writeNew(root: string, files: ReadonlyMap<string, TreeFile>): Promise<string[]> {
  const paths = [...files.keys()].sort();
  await mkdir(root, { recursive: true });
  const realRoot = await realpath(root);
  for (const file of paths) {
    // A linked folder inside the project (.claude/skills, say) must not lead out of it.
    let parent = path.dirname(path.join(root, file));
    while (!existsSync(parent)) parent = path.dirname(parent);
    const relative = path.relative(realRoot, await realpath(parent));
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new UsageError(`${parent} links to a folder outside ${root}, so ${file} was not written. Use --out <a new folder> and copy the files yourself.`);
    }
  }
  const written: string[] = [];
  try {
    for (const file of paths) {
      const target = path.join(root, file);
      await mkdir(path.dirname(target), { recursive: true });
      // wx: fails on a file that is there, whatever the checks above saw.
      const { contents, executable } = files.get(file)!;
      await writeFile(target, contents, { flag: "wx", mode: executable ? 0o755 : 0o644 });
      written.push(target);
    }
  } catch (error) {
    await Promise.all(written.map((file) => rm(file, { force: true })));
    throw error;
  }
  return paths;
}
