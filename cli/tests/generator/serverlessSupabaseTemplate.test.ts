import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TemplateManifest } from "../../src/composer/manifest";

// Static contract of the serverless.supabase template (phase 4, D13): the
// manifest, the Edge Function layout declared in config.toml, the database
// foundation, import hygiene, CI pins and the frontend env guard. The runtime
// behaviour (pgTAP, Deno tests, served functions) is verified against a local
// Supabase stack; see supabase/tests/README.md in the template.

const templatesRoot = path.resolve(__dirname, "../../templates");
const moduleRoot = path.join(templatesRoot, "serverless.supabase");
const common = path.join(moduleRoot, "files/common");
const functionsDir = path.join(common, "supabase/functions");

const read = (...parts: string[]) => readFileSync(path.join(...parts), "utf8");
const manifest = JSON.parse(read(moduleRoot, "manifest.json")) as TemplateManifest & {
  overlays: Array<Record<string, string | boolean | undefined>>;
};

type Selected = { platform?: string; projectType?: string; framework?: string; language?: string; scope: string };

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

interface FunctionBlock {
  name: string;
  verifyJwt: string | undefined;
  hasComment: boolean;
  entrypoint: string | undefined;
  importMap: string | undefined;
}

function functionBlocks(toml: string): FunctionBlock[] {
  const blocks: FunctionBlock[] = [];
  let current: FunctionBlock | undefined;
  for (const line of toml.split("\n")) {
    const header = /^\[(.+)\]\s*$/.exec(line.trim());
    if (header) {
      const match = /^functions\.([A-Za-z0-9_-]+)$/.exec(header[1]);
      current = match
        ? { name: match[1], verifyJwt: undefined, hasComment: false, entrypoint: undefined, importMap: undefined }
        : undefined;
      if (current) blocks.push(current);
      continue;
    }
    if (!current) continue;
    if (/^\s*#\s*\S/.test(line)) current.hasComment = true;
    const pair = /^\s*([a-z_]+)\s*=\s*(.+?)\s*$/.exec(line);
    if (!pair) continue;
    const value = pair[2].replace(/^"(.*)"$/, "$1");
    if (pair[1] === "verify_jwt") current.verifyJwt = value;
    if (pair[1] === "entrypoint") current.entrypoint = value;
    if (pair[1] === "import_map") current.importMap = value;
  }
  return blocks;
}

const configToml = read(common, "supabase/config.toml");
const blocks = functionBlocks(configToml);
const functionFolders = readdirSync(functionsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map((entry) => entry.name)
  .sort();

describe("serverless.supabase manifest", () => {
  const contributions: Selected[] = [
    ...manifest.overlays,
    ...(manifest.packages ?? []),
    ...(manifest.env ?? []),
    ...(manifest.rewrites ?? []),
  ] as unknown as Selected[];
  const selectorKeys = new Set([
    "scope", "source", "target", "replace", "dependencies", "devDependencies", "scripts", "allowBuilds", "keys", "path", "rule",
    "writtenBy", "platform", "projectType", "framework", "language",
  ]);

  it("is the serverless.supabase module and every contribution selects the supabase platform", () => {
    expect(manifest.id).toBe("serverless.supabase");
    for (const item of contributions) {
      expect(item.platform, JSON.stringify(item)).toBe("supabase");
      expect(["root", "frontend"], JSON.stringify(item)).toContain(item.scope);
      for (const key of Object.keys(item)) expect(selectorKeys, `unexpected key ${key}`).toContain(key);
    }
  });

  it("points every overlay at an existing folder inside the templates tree", () => {
    for (const overlay of manifest.overlays) {
      const source = path.resolve(moduleRoot, String(overlay.source));
      expect(source.startsWith(templatesRoot + path.sep), String(overlay.source)).toBe(true);
      expect(existsSync(source) && statSync(source).isDirectory(), String(overlay.source)).toBe(true);
    }
  });

  it("places supabase/ at the project root for both backend-only and full-stack projects", () => {
    const rootCommon = manifest.overlays.find((overlay) => overlay.source === "files/common");
    expect(rootCommon).toMatchObject({ scope: "root", platform: "supabase" });
    expect(rootCommon?.projectType).toBeUndefined();
    expect(existsSync(path.join(common, "supabase/config.toml"))).toBe(true);
  });

  it("pins every dependency to an exact version", () => {
    for (const contribution of manifest.packages ?? []) {
      for (const field of ["dependencies", "devDependencies"] as const) {
        for (const [name, version] of Object.entries(contribution[field] ?? {})) {
          expect(version, `${name}`).toMatch(/^\d+\.\d+\.\d+$/);
        }
      }
    }
  });

  it("gives a backend-only project the full root command surface", () => {
    const backend = manifest.packages?.find((item) => item.projectType === "backend" && item.scope === "root");
    expect(Object.keys(backend?.scripts ?? {}).sort()).toEqual(
      ["deploy", "deploy:check", "dev", "lint", "test", "types", "types:check", "verify"].sort(),
    );
    expect(backend?.devDependencies).toHaveProperty("supabase");
    expect(backend?.devDependencies).toHaveProperty("deno");
    // The same database lint CI runs: only the project's schemas, failing on warnings.
    const workflow = read(moduleRoot, "files/backend/.github/workflows/ci.yml");
    const dbLint = "supabase db lint --schema public,private --level warning --fail-on warning";
    expect(backend?.scripts?.lint).toContain(dbLint);
    expect(workflow).toContain(dbLint);
  });

  it("gives a full-stack project the root command surface, composed from both sides (patterns 1.8, spec 8.2)", () => {
    const fullstack = manifest.packages?.find((item) => item.projectType === "fullstack" && item.scope === "root");
    const scripts = fullstack?.scripts ?? {};
    for (const name of ["dev", "test", "lint", "build", "types", "verify", "deploy:check", "deploy"]) {
      expect(scripts[name], name).toBeDefined();
    }
    expect(scripts.test).toBe("{{packageManager}} run test:frontend && {{packageManager}} run test:supabase");
    expect(scripts.lint).toBe("{{packageManager}} run lint:frontend && {{packageManager}} run lint:supabase");
    expect(scripts.verify).toBe("npx --yes praxiflow@{{praxisVersion}} verify");
    // The backend's parts match the backend-only commands.
    const backend = manifest.packages?.find((item) => item.projectType === "backend" && item.scope === "root");
    expect(scripts["test:supabase"]).toBe(backend?.scripts?.test);
    expect(scripts["lint:supabase"]).toBe(backend?.scripts?.lint);
    expect(scripts["dev:supabase"]).toBe(backend?.scripts?.dev);
    // The frontend CI runs the frontend's own scripts; the backend's runs in supabase.yml.
    const frontendCi = read(moduleRoot, "files/fullstack-ci/.github/workflows/ci.yml");
    expect(frontendCi).toContain("run: {{packageManager}} run lint:frontend");
    expect(frontendCi).toContain("run: {{packageManager}} run test:frontend");
    const workspace = JSON.parse(read(moduleRoot, "files/fullstack/package.json")) as { workspaces: string[] };
    expect(workspace.workspaces).toEqual(["frontend"]);
  });

  it("connects all five frontend frameworks, TypeScript and (where the framework has it) JavaScript", () => {
    const frameworks = { next: ["typescript", "javascript"], vite: ["typescript", "javascript"], vue: ["typescript", "javascript"], astro: ["typescript", "javascript"], angular: ["typescript"] };
    for (const [framework, languages] of Object.entries(frameworks)) {
      for (const language of languages) {
        const overlays = manifest.overlays.filter(
          (overlay) => overlay.scope === "frontend" && overlay.framework === framework && overlay.language === language,
        );
        const files = overlays.flatMap((overlay) => {
          const source = path.resolve(moduleRoot, String(overlay.source));
          return filesUnder(source).map((file) =>
            path.join(String(overlay.target ?? ""), path.relative(source, file)).split(path.sep).join("/")
          );
        });
        const extension = language === "typescript" ? "ts" : "js";
        const libDirectory = framework === "next" ? "lib" : "src/lib";
        expect(files, `${framework}/${language}`).toContain(`${libDirectory}/supabase.${extension}`);
        expect(files, `${framework}/${language}`).toContain(`${libDirectory}/supabase-env.${extension}`);
      }
    }
  });
});

describe("serverless.supabase Edge Functions", () => {
  it("declares at least the two example functions", () => {
    expect(blocks.map((block) => block.name).sort()).toEqual(expect.arrayContaining(["health", "webhook_example"]));
  });

  it("has a folder for every function in config.toml and a config.toml block for every folder", () => {
    expect(blocks.map((block) => block.name).sort()).toEqual(functionFolders);
  });

  it.each(blocks.map((block) => [block.name, block] as const))(
    "%s: explicit verify_jwt with a reason, and index.ts, handler.ts, a test and deno.json",
    (name, block) => {
      expect(["true", "false"], `verify_jwt for ${name}`).toContain(block.verifyJwt);
      expect(block.hasComment, `a comment explaining ${name}'s auth mode`).toBe(true);
      for (const file of ["index.ts", "handler.ts", "handler_test.ts", "deno.json"]) {
        expect(existsSync(path.join(functionsDir, name, file)), `${name}/${file}`).toBe(true);
      }
      expect(block.entrypoint).toBe(`./functions/${name}/index.ts`);
      expect(block.importMap).toBe(`./functions/${name}/deno.json`);

      const index = read(functionsDir, name, "index.ts");
      const handler = read(functionsDir, name, "handler.ts");
      expect(index).toMatch(/if \(import\.meta\.main\) \{\s*Deno\.serve\(/);
      expect(handler).not.toMatch(/Deno\.serve|Deno\.env/);
      expect(read(functionsDir, name, "handler_test.ts")).toMatch(/Deno\.test\(/);

      if (block.verifyJwt === "false") {
        const verified = /verify(WebhookSecret|StandardWebhook|ServiceRoleBearer|SecretValue)\(/.test(index + handler);
        const publicMarker = /\/\/ @praxis:public \S.{10,}/.test(index);
        expect(verified || publicMarker, `${name} has verify_jwt = false without a verifier or @praxis:public reason`)
          .toBe(true);
      }
    },
  );

  it("keeps analytics off locally", () => {
    expect(configToml).toMatch(/\[analytics\]\s*\n(?:#.*\n)*enabled = false/);
  });

  it("imports only exact npm:/jsr: versions through identical import maps, all in the lockfile", () => {
    const shared = JSON.parse(read(functionsDir, "deno.json")) as { imports: Record<string, string> };
    for (const specifier of Object.values(shared.imports)) {
      expect(specifier).toMatch(/^(npm|jsr):@?[a-z0-9-]+(\/[a-z0-9-]+)?@\d+\.\d+\.\d+$/);
    }
    const lock = read(functionsDir, "deno.lock");
    for (const specifier of Object.values(shared.imports)) expect(lock, specifier).toContain(`"${specifier}"`);
    for (const name of functionFolders) {
      const own = JSON.parse(read(functionsDir, name, "deno.json")) as { imports: Record<string, string> };
      expect(own.imports, `${name}/deno.json`).toEqual(shared.imports);
    }
    for (const file of filesUnder(functionsDir).filter((item) => item.endsWith(".ts"))) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/esm\.sh|deno\.land|from "https?:/);
    }
  });

  it("lists every secret the functions read in .env.example, without values", () => {
    const example = read(common, "supabase/.env.example");
    const assignments = example.split("\n").filter((line) => /^[A-Z][A-Z0-9_]*=/.test(line));
    for (const line of assignments) expect(line, "example values stay empty").toMatch(/^[A-Z][A-Z0-9_]*=$/);
    const declared = new Set(assignments.map((line) => line.slice(0, line.indexOf("="))));
    const used = new Set<string>();
    for (const file of filesUnder(functionsDir).filter((item) => item.endsWith(".ts") && !item.endsWith("_test.ts"))) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!/requireEnv\(|optionalEnv\(|featureEnabled\(|Deno\.env\.get\(/.test(line)) continue;
        for (const match of line.matchAll(/"([A-Z][A-Z0-9_]{2,})"/g)) {
          if (!match[1].startsWith("SUPABASE_")) used.add(match[1]);
        }
      }
    }
    expect(used.size).toBeGreaterThan(0);
    for (const name of used) expect(declared, name).toContain(name);
  });
});

describe("serverless.supabase database foundation", () => {
  const migrationsDir = path.join(common, "supabase/migrations");
  const migrations = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();

  it("names migrations by timestamp and opens each with a header", () => {
    expect(migrations.length).toBeGreaterThan(0);
    for (const name of migrations) {
      expect(name).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
      const header = read(migrationsDir, name).split("\n").slice(0, 3).join("\n");
      expect(header, name).toMatch(/^-- Migration: /);
      expect(read(migrationsDir, name), name).toMatch(/^-- Reversible: /m);
    }
  });

  it("enables row level security on every table in the migration that creates it", () => {
    for (const name of migrations) {
      const sql = read(migrationsDir, name);
      for (const match of sql.matchAll(/create table (?:if not exists )?([a-z_]+\.[a-z_]+)/g)) {
        expect(sql, `${match[1]} in ${name}`).toContain(`alter table ${match[1]} enable row level security;`);
      }
    }
  });

  it("locks every security definer function: fixed search_path, revoked from client roles", () => {
    for (const name of migrations) {
      const sql = read(migrationsDir, name);
      for (const match of sql.matchAll(/create function ([a-z_]+\.[a-z_]+)\(([\s\S]*?)\)\s*returns[\s\S]*?\$\$;/g)) {
        if (!/security definer/.test(match[0])) continue;
        expect(match[0], match[1]).toMatch(/set search_path = ''/);
        expect(sql, match[1]).toMatch(
          new RegExp(`revoke all on function ${match[1].replace(".", "\\.")}\\([^)]*\\) from public, anon, authenticated;`),
        );
      }
    }
  });

  it("seeds the operational policy from the checked-in JSON", () => {
    const policy = JSON.parse(read(functionsDir, "_shared/operational_policy.json"));
    let latest: unknown;
    for (const name of migrations) {
      for (const match of read(migrationsDir, name).matchAll(/\$policy\$(\{[\s\S]*?\})\$policy\$/g)) {
        if (!match[1].includes("…")) latest = JSON.parse(match[1]);
      }
    }
    expect(latest).toEqual(policy);
  });

  it("asserts the foundation guarantees in pgTAP, using has_function_privilege for lockdown", () => {
    const suite = read(common, "supabase/tests/00_foundation_test.sql");
    expect(suite).toMatch(/^begin;/m);
    expect(suite).toMatch(/^rollback;/m);
    for (const fn of ["take_rate_limit", "idempotency_replay", "idempotency_record"]) {
      expect(suite).toMatch(new RegExp(`has_function_privilege\\('anon', 'public\\.${fn}\\(`));
      expect(suite).toMatch(new RegExp(`has_function_privilege\\('authenticated', 'public\\.${fn}\\(`));
    }
    const planned = Number(/select plan\((\d+)\);/.exec(suite)?.[1]);
    const assertions = suite.match(/^select (?:ok|is|isnt|is_empty|has_table|throws_ok)\(/gm)?.length;
    expect(assertions).toBe(planned);
  });
});

describe("serverless.supabase secrets, CI and frontend", () => {
  const frontendFiles = filesUnder(path.join(moduleRoot, "files/frontend"));

  it("keeps the service-role key out of every frontend file", () => {
    for (const file of frontendFiles) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/SERVICE_ROLE_KEY|SECRET_KEY/);
    }
  });

  it("ignores the real env files", () => {
    expect(read(common, "supabase/gitignore")).toMatch(/^\.env\.\*\.local$/m);
    expect(read(moduleRoot, "files/backend/gitignore")).toMatch(/^\.env\.\*$/m);
  });

  const ciFiles = [
    path.join(moduleRoot, "files/backend/.github/workflows/ci.yml"),
    path.join(moduleRoot, "files/fullstack/.github/workflows/supabase.yml"),
  ];

  it("ships the same workflow to backend-only and full-stack projects", () => {
    expect(readFileSync(ciFiles[1], "utf8")).toBe(readFileSync(ciFiles[0], "utf8"));
  });

  it("pins every action by commit SHA and the tool versions package.json pins", () => {
    const workflow = readFileSync(ciFiles[0], "utf8");
    const uses = [...workflow.matchAll(/uses:\s*(\S+)(.*)$/gm)];
    expect(uses.length).toBeGreaterThan(0);
    for (const [, reference, comment] of uses) {
      expect(reference).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
      expect(comment).toMatch(/# v\d+\.\d+\.\d+/);
    }
    const backend = manifest.packages?.find((item) => item.projectType === "backend" && item.scope === "root");
    expect(workflow).toContain(`DENO_VERSION: "${backend?.devDependencies?.deno}"`);
    expect(workflow).toContain(`SUPABASE_CLI_VERSION: "${backend?.devDependencies?.supabase}"`);
    expect(workflow).toContain("npx --yes \"praxiflow@{{praxisVersion}}\" doctor");
    for (const step of ["supabase test db", "supabase db lint", "deno fmt --check", "deno lint", "deno test"]) {
      expect(workflow).toContain(step);
    }
    expect(workflow).toMatch(/supabase start -x /);
  });

  it("deploys in the fixed order: secrets, then migrations, then functions", () => {
    const deploy = read(common, "scripts/deploy.sh");
    const secrets = deploy.indexOf("supabase secrets set");
    const push = deploy.indexOf("supabase db push");
    const functions = deploy.indexOf("supabase functions deploy");
    expect(secrets).toBeGreaterThan(0);
    expect(push).toBeGreaterThan(secrets);
    expect(functions).toBeGreaterThan(push);
    for (const script of ["deploy.sh", "deploy-check.sh", "verify-secrets.sh"]) {
      expect(statSync(path.join(common, "scripts", script)).mode & 0o111, script).not.toBe(0);
    }
  });

  describe.each([
    ["typescript", "files/frontend/shared/typescript/supabase-env.ts"],
    ["javascript", "files/frontend/shared/javascript/supabase-env.js"],
  ])("frontend env guard (%s)", (_language, file) => {
    const names = { url: "VITE_SUPABASE_URL", publishableKey: "VITE_SUPABASE_PUBLISHABLE_KEY" };
    const jwt = (role: string) =>
      ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role })).toString("base64url"), "signature"].join(".");
    const load = async () =>
      (await import(path.join(moduleRoot, file))) as typeof import(
        "../../templates/serverless.supabase/files/frontend/shared/typescript/supabase-env"
      );

    it("accepts a project URL and a publishable or anon key", async () => {
      const { readSupabaseEnv } = await load();
      expect(readSupabaseEnv({ url: "https://abc.supabase.co", publishableKey: "sb_publishable_x" }, names)).toEqual({
        url: "https://abc.supabase.co",
        publishableKey: "sb_publishable_x",
      });
      expect(readSupabaseEnv({ url: "http://127.0.0.1:54321", publishableKey: jwt("anon") }, names).url).toBe(
        "http://127.0.0.1:54321",
      );
    });

    it("names the missing key", async () => {
      const { readSupabaseEnv } = await load();
      expect(() => readSupabaseEnv({ publishableKey: "sb_publishable_x" }, names)).toThrow(/VITE_SUPABASE_URL/);
      expect(() => readSupabaseEnv({ url: "https://abc.supabase.co" }, names)).toThrow(
        /VITE_SUPABASE_PUBLISHABLE_KEY/,
      );
    });

    it("refuses secret and service-role keys, and plain http outside local development", async () => {
      const { readSupabaseEnv } = await load();
      expect(() => readSupabaseEnv({ url: "https://abc.supabase.co", publishableKey: "sb_secret_x" }, names)).toThrow(
        /secret or service-role/,
      );
      expect(() =>
        readSupabaseEnv({ url: "https://abc.supabase.co", publishableKey: jwt("service_role") }, names)
      ).toThrow(/secret or service-role/);
      expect(() => readSupabaseEnv({ url: "http://abc.supabase.co", publishableKey: "sb_publishable_x" }, names))
        .toThrow(/https/);
    });
  });
});
