import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type FrontendFramework, type Language, validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// Spec 9.2, the frontend production baseline: public settings checked when
// the frontend builds, security headers in every config that can send them,
// and an error boundary and a not-found page in the starter. The real
// install, lint, test and build of each framework run outside this suite
// (the slice's verification); these tests keep the templates' contract.

const templatesRoot = path.resolve(__dirname, "../../templates");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function temporary(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

async function generate(input: Record<string, unknown>): Promise<string> {
  const root = await temporary("praxis-frontend-baseline-");
  return generateProject(
    validateConfig({
      ...(input.schemaVersion === 4 ? {} : { deployment: [] }),
      packageManager: "npm",
      ...input,
      installDependencies: false,
      initializeGit: false,
    }),
    { cwd: root, templatesRoot, praxisVersion: "9.9.9" },
  );
}

function frontendOnly(framework: FrontendFramework, language: Language, extra: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    name: "site",
    projectType: "frontend",
    language,
    frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
    ...extra,
  };
}

function expressFullstack(framework: FrontendFramework, language: Language, deployment: string[] = []) {
  return {
    schemaVersion: 1,
    name: "shop",
    projectType: "fullstack",
    language,
    frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
    backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    deployment,
  };
}

function serverless(platform: "convex" | "supabase", framework: FrontendFramework, language: Language = "typescript") {
  return {
    schemaVersion: 4,
    name: "notes",
    shape: "fullstack",
    backend: { architecture: "serverless", platform, auth: { provider: "platform" } },
    frontend: { framework, language, deployment: [] },
  };
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

type PublicEnvModule = {
  OPTIONAL_KEYS: string[];
  checkPublicEnv(env: Record<string, string | undefined>, file?: string): Array<{ key: string; problem: string }>;
  assertPublicEnv(env: Record<string, string | undefined>, file?: string): void;
  exampleEnv(file?: string): string;
  readExample(file?: string): Map<string, string>;
  publicEnv(): { name: string; apply: string; configResolved(config: { env: Record<string, string> }): void };
};

const MODULE_FILE = path.join(templatesRoot, "frontend.next/files/public-env/public-env.mjs");

describe("public-env.mjs: the build-time check of public settings", () => {
  let env: PublicEnvModule;
  let example: string;

  beforeAll(async () => {
    env = (await import(pathToFileURL(MODULE_FILE).href)) as PublicEnvModule;
    example = path.join(await temporary("praxis-public-env-"), ".env.example");
    await writeFile(example, "NEXT_PUBLIC_API_URL=http://localhost:4000\nNEXT_PUBLIC_APP_URL=\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=\n");
  });

  it("names every required key that is missing or blank, and never an optional one", () => {
    expect(env.checkPublicEnv({}, example)).toEqual([
      { key: "NEXT_PUBLIC_API_URL", problem: "is not set" },
      { key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", problem: "is not set" },
    ]);
    expect(env.checkPublicEnv({ NEXT_PUBLIC_API_URL: "  ", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" }, example))
      .toEqual([{ key: "NEXT_PUBLIC_API_URL", problem: "is not set" }]);
  });

  it("requires an http(s) URL for a _URL key, the optional ones included when set", () => {
    const problems = env.checkPublicEnv({
      NEXT_PUBLIC_API_URL: "localhost:4000",
      NEXT_PUBLIC_APP_URL: "ftp://example.com",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "key",
    }, example);
    expect(problems.map(({ key }) => key)).toEqual(["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_APP_URL"]);
    expect(env.checkPublicEnv({ NEXT_PUBLIC_API_URL: "https://api.example.com", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "key" }, example)).toEqual([]);
  });

  it("throws one error that lists each key and says where to set it", () => {
    expect(() => env.assertPublicEnv({}, example)).toThrowError(/NEXT_PUBLIC_API_URL is not set\n {2}NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set/);
    try {
      env.assertPublicEnv({}, example);
    } catch (error) {
      expect((error as Error).name).toBe("PublicEnvError");
      expect((error as Error & { keys: string[] }).keys).toEqual(["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
      expect((error as Error).message).toContain(".env.example lists every public setting");
    }
  });

  it("requires nothing when the project has no .env.example", () => {
    expect(env.checkPublicEnv({}, path.join(path.dirname(example), "missing.env"))).toEqual([]);
  });

  it("prints a check build's env: example values, placeholders for blank required keys", () => {
    expect(env.exampleEnv(example)).toBe("NEXT_PUBLIC_API_URL=http://localhost:4000\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=placeholder");
    const lines = Object.fromEntries(env.exampleEnv(example).split("\n").map((line) => line.split("=")));
    expect(env.checkPublicEnv(lines, example)).toEqual([]);
  });

  it("is a Vite plugin that checks builds only, with the env Vite loaded", () => {
    const plugin = env.publicEnv();
    expect(plugin).toMatchObject({ name: "praxis:public-env", apply: "build" });
    expect(() => plugin.configResolved({ env: {} })).not.toThrow(); // the template has no .env.example
  });
});

const FRAMEWORK_TARGETS: Array<{ framework: FrontendFramework; language: Language }> = [
  { framework: "next", language: "typescript" },
  { framework: "next", language: "javascript" },
  { framework: "vite", language: "typescript" },
  { framework: "vite", language: "javascript" },
  { framework: "vue", language: "typescript" },
  { framework: "vue", language: "javascript" },
  { framework: "astro", language: "typescript" },
  { framework: "astro", language: "javascript" },
  { framework: "angular", language: "typescript" },
];

const ts = (language: Language, typescript: string, javascript: string) => (language === "typescript" ? typescript : javascript);

/** The starter's error boundary or error page, not-found page and the test of both. */
function pages(framework: FrontendFramework, language: Language): string[] {
  switch (framework) {
    case "next":
      return ["app/error", "app/global-error", "app/not-found"].map((file) => `${file}.${ts(language, "tsx", "jsx")}`)
        .concat(`test/pages.test.${ts(language, "tsx", "jsx")}`);
    case "vite":
      return ["src/ErrorBoundary", "src/NotFound"].map((file) => `${file}.${ts(language, "tsx", "jsx")}`)
        .concat(`test/pages.test.${ts(language, "tsx", "jsx")}`);
    case "vue":
      return ["src/ErrorBoundary.vue", "src/NotFound.vue", `test/pages.test.${ts(language, "ts", "js")}`];
    case "astro":
      return ["src/pages/404.astro", "src/pages/500.astro", `test/pages.test.${ts(language, "ts", "js")}`];
    case "angular":
      return ["src/app/error-handler.ts", "src/app/not-found.ts", "src/app/pages.spec.ts"];
  }
}

/** The config file that runs the check, and what it must contain. */
const CHECKED_BY: Record<Exclude<FrontendFramework, "angular">, { file: string; contains: string[] }> = {
  next: { file: "next.config.mjs", contains: ["PHASE_PRODUCTION_BUILD", 'await import("./public-env.mjs")', "assertPublicEnv(process.env)"] },
  vite: { file: "vite.config.js", contains: ['import { publicEnv } from "./public-env.mjs";', "plugins: [publicEnv(), seo(), react(), tailwindcss()],"] },
  vue: { file: "vite.config.mjs", contains: ['import { publicEnv } from "./public-env.mjs";', "plugins: [publicEnv(), seo(), vue(), tailwindcss()],"] },
  astro: { file: "astro.config.mjs", contains: ['import { publicEnv } from "./public-env.mjs";', "plugins: [publicEnv(), tailwindcss()]"] },
};

describe.each(FRAMEWORK_TARGETS)("$framework ($language) starter", ({ framework, language }) => {
  it("ships an error boundary or error page, a not-found page and a test of both", async () => {
    const project = await generate(frontendOnly(framework, language));
    for (const file of pages(framework, language)) expect(existsSync(path.join(project, file)), file).toBe(true);
  });

  it("checks its public settings when it builds, except Angular, which reads no environment", async () => {
    const project = await generate(frontendOnly(framework, language));
    if (framework === "angular") {
      expect(existsSync(path.join(project, "public-env.mjs"))).toBe(false);
      return;
    }
    expect(await read(project, "public-env.mjs")).toBe(await readFile(MODULE_FILE, "utf8"));
    const { file, contains } = CHECKED_BY[framework];
    const config = await read(project, file);
    for (const text of contains) expect(config, `${file}: ${text}`).toContain(text);
  });

  it("wires the pages into the app entry", async () => {
    const project = await generate(frontendOnly(framework, language));
    if (framework === "vite") {
      const main = await read(project, `src/main.${ts(language, "tsx", "jsx")}`);
      expect(main).toContain("<ErrorBoundary>");
      expect(main).toContain("{home ? <App /> : <NotFound />}");
    } else if (framework === "vue") {
      const main = await read(project, `src/main.${ts(language, "ts", "js")}`);
      expect(main).toContain("h(ErrorBoundary, null, { default: () => h(Page) })");
      expect(main).toContain("home ? App : NotFound");
    } else if (framework === "angular") {
      const main = await read(project, "src/main.ts");
      expect(main).toContain("{ provide: ErrorHandler, useClass: AppErrorHandler }");
      expect(main).toContain("home ? App : NotFound");
    }
  });
});

/** The one header set every config sends, in the order each file lists it. */
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "base-uri 'self'; frame-ancestors 'none'; object-src 'none'",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=(), usb=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
};

function nextHeaders(config: string): Record<string, string> {
  return Object.fromEntries([...config.matchAll(/\{ key: "([^"]+)", value: "([^"]+)" \}/g)].map((match) => [match[1], match[2]]));
}

function nginxHeaders(config: string): Record<string, string> {
  return Object.fromEntries([...config.matchAll(/^ {2}add_header (\S+) "([^"]+)" always;$/gm)].map((match) => [match[1], match[2]]));
}

function netlifyHeaders(toml: string): Record<string, string> {
  const block = toml.slice(toml.indexOf("[[headers]]"));
  expect(block).toContain('for = "/*"');
  return Object.fromEntries([...block.matchAll(/^ {4}([A-Za-z-]+) = "([^"]+)"$/gm)].map((match) => [match[1], match[2]]));
}

describe("security headers", () => {
  it("Next.js sends them from next.config.mjs, and hides X-Powered-By", async () => {
    const project = await generate(frontendOnly("next", "typescript", { deployment: ["vercel", "netlify", "docker"] }));
    const config = await read(project, "next.config.mjs");
    expect(nextHeaders(config)).toEqual(SECURITY_HEADERS);
    expect(config).toContain('source: "/:path*"');
    expect(config).toContain("poweredByHeader: false");
    // Vercel and Netlify apply next.config.mjs's headers to a Next.js app; one source of truth.
    expect(JSON.parse(await read(project, "vercel.json")).headers).toBeUndefined();
    expect(await read(project, "netlify.toml")).not.toContain("[[headers]]");
    // The Docker image copies next.config.* into its runtime stage; it must load there without public-env.mjs.
    expect(config).not.toMatch(/^import .*public-env/m);
  });

  it.each(["vite", "vue", "astro", "angular"] as const)("%s sends them from vercel.json, netlify.toml and the Docker image's nginx", async (framework) => {
    const project = await generate(frontendOnly(framework, "typescript", { deployment: ["vercel", "netlify", "docker"] }));
    const vercel = JSON.parse(await read(project, "vercel.json")) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites?: Array<{ source: string; destination: string }>;
    };
    expect(vercel.headers).toHaveLength(1);
    expect(vercel.headers[0].source).toBe("/(.*)");
    expect(Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value]))).toEqual(SECURITY_HEADERS);
    expect(netlifyHeaders(await read(project, "netlify.toml"))).toEqual(SECURITY_HEADERS);
    const nginx = await read(project, "nginx.conf");
    expect(nginxHeaders(nginx)).toEqual(SECURITY_HEADERS);
    expect(nginx).toContain("server_tokens off;");
    if (framework === "astro") {
      // A static site: unknown paths get the site's 404 page with status 404.
      expect(vercel.rewrites).toBeUndefined();
      expect(nginx).toContain("error_page 404 /404.html;");
      expect(nginx).toContain("try_files $uri $uri/ $uri.html =404;");
    } else {
      // A single-page app: unknown paths reach the app, which shows its not-found page.
      expect(vercel.rewrites).toEqual([{ source: "/(.*)", destination: "/index.html" }]);
      expect(nginx).toContain("try_files $uri $uri/ $uri.html /index.html;");
    }
  });
});

describe("public settings beside a backend", () => {
  let check: PublicEnvModule["checkPublicEnv"];
  beforeAll(async () => {
    check = ((await import(pathToFileURL(MODULE_FILE).href)) as PublicEnvModule).checkPublicEnv;
  });

  it.each([
    { name: "Express + Next.js", input: () => expressFullstack("next", "typescript"), keys: ["NEXT_PUBLIC_API_URL"] },
    { name: "Express + Vite", input: () => expressFullstack("vite", "javascript"), keys: ["VITE_API_URL"] },
    { name: "Express + Vue", input: () => expressFullstack("vue", "typescript"), keys: ["VITE_API_URL"] },
    { name: "Express + Astro", input: () => expressFullstack("astro", "typescript"), keys: ["PUBLIC_API_URL"] },
    { name: "Convex + Vue", input: () => serverless("convex", "vue"), keys: ["VITE_CONVEX_URL"] },
    { name: "Convex + Next.js", input: () => serverless("convex", "next"), keys: ["NEXT_PUBLIC_CONVEX_URL"] },
    { name: "Supabase + Next.js", input: () => serverless("supabase", "next"), keys: ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"] },
    { name: "Supabase + Vue", input: () => serverless("supabase", "vue"), keys: ["VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_URL"] },
    { name: "Supabase + Astro", input: () => serverless("supabase", "astro", "javascript"), keys: ["PUBLIC_SUPABASE_PUBLISHABLE_KEY", "PUBLIC_SUPABASE_URL"] },
  ])("$name: an empty build environment names $keys", async ({ input, keys }) => {
    const project = await generate(input());
    const example = path.join(project, "frontend/.env.example");
    expect(check({}, example).map(({ key }) => key)).toEqual(keys);
    // The CI step's env passes the check.
    const env = (await import(pathToFileURL(path.join(project, "frontend/public-env.mjs")).href)) as PublicEnvModule;
    const lines = Object.fromEntries(env.exampleEnv().split("\n").filter(Boolean).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
    expect(check(lines, example)).toEqual([]);
  });

  it("the Supabase frontend points at the local stack by default and holds no secret", async () => {
    for (const framework of ["next", "vite", "vue", "astro"] as const) {
      const project = await generate(serverless("supabase", framework));
      const example = await read(project, "frontend/.env.example");
      expect(example, framework).toMatch(/^(NEXT_PUBLIC_|VITE_|PUBLIC_)SUPABASE_URL=http:\/\/127\.0\.0\.1:54321$/m);
      expect(example, framework).toMatch(/^(NEXT_PUBLIC_|VITE_|PUBLIC_)SUPABASE_PUBLISHABLE_KEY=$/m);
      expect(example, framework).not.toMatch(/SERVICE_ROLE|SECRET/);
    }
  });

  it("every frontend CI writes the check build's env before it builds, in one identical step", async () => {
    const workflows = [
      await read(await generate(frontendOnly("vue", "typescript")), ".github/workflows/ci.yml"),
      await read(await generate(frontendOnly("angular", "typescript")), ".github/workflows/ci.yml"),
      await read(await generate(expressFullstack("next", "typescript")), ".github/workflows/ci.yml"),
      await read(await generate(serverless("supabase", "astro")), ".github/workflows/ci.yml"),
      await read(await generate(serverless("convex", "vite")), ".github/workflows/ci.yml"),
    ];
    const step = /( {6}- name: Public settings for the check build\n(?: {8}.*\n)+?)( {6}- name: Build\n)/;
    const steps = workflows.map((workflow) => step.exec(workflow)?.[1]);
    for (const found of steps) {
      expect(found).toBeDefined();
      expect(found).toContain('node "$dir/public-env.mjs" example > "$dir/.env.production.local"');
    }
    expect(new Set(steps).size).toBe(1);
  });

  it("Compose builds the frontend image with .env.example's local value as the default", async () => {
    const project = await generate(expressFullstack("next", "typescript", ["docker"]));
    const compose = await read(project, "docker-compose.yml");
    expect(compose).toContain("        - NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL:-http://localhost:4000}\n");
    // A blank (optional) key keeps its bare form: it is passed only when set.
    expect(compose).toContain("        - NEXT_PUBLIC_APP_URL\n");
    expect(await read(project, "frontend/Dockerfile.frontend")).toContain("ARG NEXT_PUBLIC_API_URL\n");
  });
});

describe("landing-page templates keep the baseline", () => {
  it.each([
    { framework: "next" as const, style: "omni", page: "app/page.tsx", keep: ["app/error.tsx", "app/not-found.tsx", "app/global-error.tsx", "public-env.mjs"] },
    { framework: "vite" as const, style: "omni", page: "src/App.tsx", keep: ["src/ErrorBoundary.tsx", "src/NotFound.tsx", "src/main.tsx", "public-env.mjs"] },
  ])("$framework with $style", async ({ framework, style, page, keep }) => {
    const project = await generate(frontendOnly(framework, "typescript", {
      frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "template", style } },
    }));
    expect(await read(project, page)).not.toContain("Built with Praxis Flow.");
    for (const file of keep) expect(existsSync(path.join(project, file)), file).toBe(true);
    if (framework === "vite") expect(await read(project, "src/main.tsx")).toContain("<ErrorBoundary>");
  });
});
