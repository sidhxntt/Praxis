import { describe, expect, it } from "vitest";
import {
  CHECK_RULES,
  checkAnchors,
  checkConvexAuthMarkers,
  checkConvexDataAccess,
  checkConvexValidators,
  checkEnvOutsideConfig,
  checkModules,
  checkOutsideLayers,
  checkSupabaseMigrationHeaders,
  checkSupabaseRls,
  checkSupabaseServiceRole,
  checkSupabaseTypes,
  checkSupabaseVerifyJwt,
  runArchitectureChecks,
} from "../../src/foundation";
import { hasVerifier, maskSql } from "../../src/foundation/checks";
import { recordFor } from "./fixtures";

/** A clean Express project: no check reports anything. */
const EXPRESS: Record<string, string> = {
  "src/server.ts": [
    "// @praxis:imports",
    'import { loadConfig } from "./config";',
    "// @praxis:config",
    "const config = loadConfig(process.env);",
    "// @praxis:platform",
    "// @praxis:middleware",
    "// @praxis:shutdown",
    "// @praxis:startup",
  ].join("\n"),
  "src/app.ts": "export const createApp = () => ({});\n",
  // background-jobs (in the fixture's capabilities): the worker is its process's composition root.
  "src/jobs/worker.ts": "// @praxis:imports\nconst config = loadConfig(process.env);\n// @praxis:platform\nexport const JOBS = {\n  // @praxis:jobs\n};\n",
  "src/http/router.ts": "// @praxis:imports\n// @praxis:routes\n",
  "prisma/schema.prisma": "// @praxis:models\n",
  "openapi/openapi.yaml": "# @praxis:openapi-paths\n# @praxis:openapi-schemas\n# @praxis:openapi-components\n",
  "src/config/index.ts": "// @praxis:config-shape\n// @praxis:config\nexport const loadConfig = (env: NodeJS.ProcessEnv) => ({ port: env.PORT ?? process.env.PORT });\n// @praxis:config-values\n",
  "test/support/env.ts": "export const REQUIRED_TEST_ENV = {\n  // @praxis:config\n};\n",
  "src/platform/database.ts": "export const database = {};\n",
  "src/modules/orders/index.ts": 'export * from "./routes";\n',
  "src/modules/orders/routes.ts": "export const routes = [];\n",
  "src/modules/orders/orders.test.ts": 'process.env.START_SERVER = "false";\n',
  "src/modules/users/index.ts": "export {};\n",
  "src/modules/users/users.test.ts": "export {};\n",
  "src/modules/README.md": "# notes\n",
  "README.md": "# shop\n",
};

describe("environment reads outside config", () => {
  const record = recordFor("express");

  it("passes config, the composition root and tests", () => {
    expect(checkEnvOutsideConfig(record, EXPRESS)).toEqual([]);
  });

  it("reports the file and line, and ignores comments", () => {
    const findings = checkEnvOutsideConfig(record, {
      ...EXPRESS,
      "src/modules/orders/service.ts": "// process.env is not read here\nexport const key = () =>\n  process.env.API_KEY;\n",
    });
    expect(findings).toEqual([
      expect.objectContaining({ file: "src/modules/orders/service.ts", line: 3, rule: CHECK_RULES.envOutsideConfig, severity: "error" }),
    ]);
    expect(findings[0].fix).toMatch(/typed config/);
  });

  it.each([
    ["django", "backend/modules/orders/services.py", "import os\nKEY = os.environ['KEY']\n", 2],
    ["django", "backend/core/platform/cache.py", "from os import getenv\n", 1],
    ["gin", "internal/modules/orders/service.go", 'package orders\n\nimport "os"\n\nvar key = os.Getenv("KEY")\n', 5],
    ["supabase", "supabase/functions/send/handler.ts", 'export const key = Deno.env.get("KEY");\n', 1],
    ["convex", "convex/tasks/handler.ts", "export const key = process.env.KEY;\n", 1],
  ] as const)("%s: reports %s", (kind, file, contents, line) => {
    expect(checkEnvOutsideConfig(recordFor(kind), { [file]: contents })).toEqual([
      expect.objectContaining({ file, line, rule: CHECK_RULES.envOutsideConfig }),
    ]);
  });

  it.each([
    ["django", "backend/config/settings/base.py", "import os\nDEBUG = os.environ.get('DEBUG')\n"],
    ["django", "backend/modules/orders/tests/test_views.py", "import os\nos.environ['X'] = '1'\n"],
    ["gin", "internal/config/config.go", 'package config\n\nimport "os"\n\nvar a = os.Getenv("A")\n'],
    ["gin", "internal/modules/orders/service_test.go", 'package orders\n\nimport "os"\n\nvar a = os.Getenv("A")\n'],
    ["supabase", "supabase/functions/_shared/config.ts", 'export const key = Deno.env.get("KEY");\n'],
    ["convex", "convex/_shared/config.ts", "export const key = process.env.KEY;\n"],
    ["convex", "convex/auth.config.ts", "export default { providers: [{ domain: process.env.CLERK_ISSUER }] };\n"],
  ] as const)("%s: allows %s", (kind, file, contents) => {
    expect(checkEnvOutsideConfig(recordFor(kind), { [file]: contents })).toEqual([]);
  });
});

describe("feature modules", () => {
  const record = recordFor("express");

  it("passes features with a public entry and a test", () => {
    expect(checkModules(record, EXPRESS)).toEqual([]);
  });

  it("reports a missing public entry, a missing test and an unrecorded feature", () => {
    const findings = checkModules(record, { ...EXPRESS, "src/modules/invoices/service.ts": "export {};\n" });
    expect(findings.map((finding) => [finding.file, finding.rule, finding.severity])).toEqual([
      ["src/modules/invoices", CHECK_RULES.modulePublicEntry, "error"],
      ["src/modules/invoices", CHECK_RULES.moduleTest, "error"],
      ["src/modules/invoices", CHECK_RULES.featureNotInRecord, "warning"],
    ]);
    expect(findings[0].line).toBeNull();
    expect(findings[0].fix).toBe("Create src/modules/invoices/index.ts and export from it what other features may use.");
  });

  it("ignores folders without source files", () => {
    expect(checkModules(record, { ...EXPRESS, "src/modules/drafts/notes.md": "x" })).toEqual([]);
  });

  it("knows each stack's entry and test names", () => {
    expect(checkModules(recordFor("django"), {
      "backend/modules/orders/__init__.py": "",
      "backend/modules/orders/tests/test_views.py": "",
    })).toEqual([]);
    expect(checkModules(recordFor("gin"), { "internal/modules/orders/service.go": "package orders\n" }).map((finding) => finding.rule)).toEqual([
      CHECK_RULES.moduleTest,
      CHECK_RULES.featureNotInRecord,
    ]);
    expect(checkModules(recordFor("convex"), {
      "convex/tasks/handler.ts": "",
      "convex/tasks/handler.test.ts": "",
      "convex/_shared/auth.ts": "",
      "convex/schema.ts": "",
    })).toEqual([]);
    expect(checkModules(recordFor("supabase"), {
      "supabase/functions/send/handler.ts": "",
      "supabase/functions/_shared/http.ts": "",
    }).map((finding) => finding.rule)).toEqual([CHECK_RULES.modulePublicEntry, CHECK_RULES.moduleTest, CHECK_RULES.featureNotInRecord]);
  });
});

describe("anchors", () => {
  const record = recordFor("express");

  it("passes when every anchor is present", () => {
    expect(checkAnchors(record, EXPRESS)).toEqual([]);
  });

  it("reports a removed anchor and a missing file", () => {
    const files = { ...EXPRESS, "src/server.ts": EXPRESS["src/server.ts"].replace("// @praxis:middleware", "// @praxis:middleware-before") };
    delete (files as Record<string, string>)["src/http/router.ts"];
    const findings = checkAnchors(record, files);
    expect(findings.map((finding) => [finding.file, finding.message])).toEqual([
      ["src/http/router.ts", "src/http/router.ts is missing, so its anchor @praxis:imports is gone."],
      ["src/http/router.ts", "src/http/router.ts is missing, so its anchor @praxis:routes is gone."],
      ["src/server.ts", "src/server.ts no longer has the anchor @praxis:middleware."],
    ]);
  });

  it("looks inside the backend folder of a full-stack project", () => {
    const findings = checkAnchors(recordFor("django"), { "backend/config/urls.py": "# @praxis:imports\n# @praxis:routes\n" });
    expect(findings.some((finding) => finding.file === "backend/config/urls.py")).toBe(false);
    expect(findings.some((finding) => finding.file === "backend/config/asgi.py")).toBe(true);
  });
});

describe("files outside the layers", () => {
  it("warns about a source file no layer declares, and ignores other files", () => {
    const findings = checkOutsideLayers(recordFor("express"), { ...EXPRESS, "src/utils/strings.ts": "export {};\n", "scripts/x.ts": "" });
    expect(findings).toEqual([
      expect.objectContaining({ file: "src/utils/strings.ts", rule: CHECK_RULES.outsideLayers, severity: "warning", line: null }),
    ]);
    expect(findings[0].fix).toContain("npx praxiflow@2.0.0 explain src/utils/strings.ts");
  });

  it("passes a clean project", () => {
    expect(checkOutsideLayers(recordFor("express"), EXPRESS)).toEqual([]);
  });

  it("warns about a stray Convex file at the top of convex/", () => {
    expect(checkOutsideLayers(recordFor("convex"), { "convex/helpers.ts": "", "convex/tasks/handler.ts": "" }).map((finding) => finding.file)).toEqual([
      "convex/helpers.ts",
    ]);
  });
});

describe("Supabase row level security", () => {
  const record = recordFor("supabase");

  it("passes tables that enable RLS, in any later migration", () => {
    expect(checkSupabaseRls(record, {
      "supabase/migrations/20261221000000_init.sql": [
        "-- What: profiles. Why: users. Reversible: drop table.",
        "create table public.profiles (id uuid primary key);",
        "alter table public.profiles enable row level security;",
        'create table if not exists "Notes" (id int);',
        "create table private.rate_limits (k text);",
        "create temporary table scratch (x int);",
      ].join("\n"),
      "supabase/migrations/20261222000000_notes.sql": 'alter table only public."Notes" enable row level security;\n',
    })).toEqual([]);
  });

  it("reports a public table without RLS at its create statement", () => {
    const findings = checkSupabaseRls(record, {
      "supabase/migrations/20261221000000_init.sql": "\n\ncreate table profiles (\n  id uuid primary key\n);\n",
    });
    expect(findings).toEqual([
      expect.objectContaining({ file: "supabase/migrations/20261221000000_init.sql", line: 3, rule: CHECK_RULES.supabaseRls, severity: "error" }),
    ]);
    expect(findings[0].message).toBe("Table public.profiles does not have row level security enabled.");
    expect(findings[0].fix).toContain("alter table public.profiles enable row level security;");
  });

  it("follows disable, rename, set schema and drop in migration order", () => {
    const findings = checkSupabaseRls(record, {
      "supabase/migrations/1_a.sql": "create table a (x int); alter table a enable row level security;\ncreate table b (x int);\ncreate table c (x int);\ncreate table d (x int);",
      "supabase/migrations/2_b.sql": "alter table a disable row level security;\nalter table b rename to bb;\nalter table c set schema private;\ndrop table if exists d;",
      "supabase/migrations/3_c.sql": "alter table public.bb enable row level security;",
    });
    expect(findings.map((finding) => finding.message)).toEqual(["Table public.a does not have row level security enabled."]);
  });

  it("is not fooled by comments, strings or function bodies", () => {
    const findings = checkSupabaseRls(record, {
      "supabase/migrations/1_a.sql": [
        "-- create table ghost (x int);",
        "/* create table ghost2 (x int); */",
        "select 'create table ghost3 (x int)';",
        "create function f() returns void language plpgsql as $$ begin create table ghost4 (x int); end $$;",
        "create table real_one (x int);",
        "-- alter table real_one enable row level security;",
      ].join("\n"),
    });
    expect(findings.map((finding) => [finding.message, finding.line])).toEqual([["Table public.real_one does not have row level security enabled.", 5]]);
  });

  it("maskSql keeps positions and quoted identifiers", () => {
    const sql = "select 'a''b' from \"T\" -- c\n/* d */ $x$ e $x$;";
    const masked = maskSql(sql);
    expect(masked.length).toBe(sql.length);
    expect(masked).toContain('"T"');
    expect(masked).not.toMatch(/a''b|-- c|\/\* d|\$x\$/);
    expect(masked.split("\n").length).toBe(2);
  });
});

describe("Supabase migration headers", () => {
  const record = recordFor("supabase");
  it("accepts the header add migration writes, and warns on a migration without one", () => {
    const findings = checkSupabaseMigrationHeaders(record, {
      "supabase/migrations/20261221000000_ok.sql": "-- Migration: ok\n--\n-- What: adds a table.\n-- Why: notes.\n-- Reversible: yes, drop it in a new migration.\n\ncreate table x ();\n",
      "supabase/migrations/20261222000000_bare.sql": "-- adds a column\nalter table x add column y int;\n-- What: too late\n",
    });
    expect(findings).toEqual([
      expect.objectContaining({
        file: "supabase/migrations/20261222000000_bare.sql",
        line: 1,
        rule: CHECK_RULES.supabaseMigrationHeader,
        severity: "warning",
        message: expect.stringContaining("What, Why, Reversible"),
      }),
    ]);
  });
});

describe("Supabase generated types", () => {
  const record = recordFor("supabase");
  const migration = "-- What: x\n-- Why: x\n-- Reversible: x\ncreate table public.notes (id uuid);\nalter table public.notes enable row level security;\ncreate table private.secrets (id int);\n";
  it("passes when every public table has a type", () => {
    expect(checkSupabaseTypes(record, {
      "supabase/migrations/20261221000000_notes.sql": migration,
      "types/database.ts": "export type Database = {\n  public: {\n    Tables: {\n      notes: {\n        Row: {}\n      }\n    }\n  }\n}\n",
    })).toEqual([]);
  });
  it("fails, naming the migration, when a public table is missing from types/database.ts", () => {
    const findings = checkSupabaseTypes(record, {
      "supabase/migrations/20261221000000_notes.sql": migration,
      "types/database.ts": "export type Database = {\n  public: {\n    Tables: {\n      [_ in never]: never\n    }\n  }\n}\n",
    });
    expect(findings).toEqual([
      expect.objectContaining({
        file: "types/database.ts",
        rule: CHECK_RULES.supabaseTypesStale,
        severity: "error",
        message: expect.stringContaining("public.notes, which supabase/migrations/20261221000000_notes.sql:4 creates"),
      }),
    ]);
  });
});

describe("Supabase verify_jwt", () => {
  const record = recordFor("supabase");
  const config = [
    "[functions.send-email]",
    "# database webhook: shared header secret",
    "verify_jwt = false",
    "",
    '[functions."public-form"]',
    "verify_jwt = false",
    "",
    "[functions.profile]",
    "verify_jwt = true",
    "",
    "[functions.unsafe]",
    "verify_jwt = false # no verifier",
  ].join("\n");

  it("passes verified, public-with-reason and JWT functions; reports the rest", () => {
    const findings = checkSupabaseVerifyJwt(record, {
      "supabase/config.toml": config,
      "supabase/functions/send-email/index.ts": 'import { verifyWebhookSecret as verify } from "../_shared/auth.ts";\nDeno.serve(async (req) => { verify(req); });\n',
      "supabase/functions/public-form/index.ts": "// @praxis:public contact form, rate-limited per IP\n",
      "supabase/functions/profile/index.ts": "",
      "supabase/functions/unsafe/index.ts": 'import { callerFromJwt } from "../_shared/auth.ts";\ncallerFromJwt();\n',
    });
    expect(findings).toEqual([
      expect.objectContaining({ file: "supabase/config.toml", line: 12, rule: CHECK_RULES.supabaseVerifyJwt, severity: "error" }),
    ]);
    expect(findings[0].message).toContain("Function unsafe");
  });

  it("reports a function whose entry does not exist", () => {
    expect(checkSupabaseVerifyJwt(record, { "supabase/config.toml": "[functions.ghost]\nverify_jwt = false\n" })[0].message).toContain("does not exist");
  });

  it("hasVerifier needs an imported verifier that is called, or a public marker with a reason", () => {
    expect(hasVerifier('import { verifyStandardWebhook } from "../_shared/auth.ts";\nverifyStandardWebhook(req);')).toBe(true);
    expect(hasVerifier('import { verifyStandardWebhook } from "../_shared/auth.ts";\n')).toBe(false);
    expect(hasVerifier("function verifyWebhookSecret() {}\nverifyWebhookSecret();")).toBe(false);
    expect(hasVerifier("// @praxis:public\n")).toBe(false);
    expect(hasVerifier("// @praxis:public newsletter sign-up\n")).toBe(true);
  });
});

describe("Supabase service-role key in frontend code", () => {
  it("reports the frontend file and line, and ignores the backend", () => {
    const findings = checkSupabaseServiceRole(recordFor("supabase"), {
      "frontend/src/lib/supabase.ts": "const url = import.meta.env.VITE_SUPABASE_URL;\nconst key = import.meta.env.SUPABASE_SERVICE_ROLE_KEY;\n",
      "frontend/README.md": "Never use SUPABASE_SERVICE_ROLE_KEY here.",
      "supabase/functions/_shared/clients.ts": 'Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");',
    });
    expect(findings).toEqual([
      expect.objectContaining({ file: "frontend/src/lib/supabase.ts", line: 2, rule: CHECK_RULES.supabaseServiceRole }),
    ]);
  });

  it("reports bundler-prefixed and camelCase names that reach the browser", () => {
    const findings = checkSupabaseServiceRole(recordFor("supabase"), {
      "frontend/src/vite.ts": "const key = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;\n",
      "frontend/src/next.ts": "const key = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY;\n",
      "frontend/src/svelte.ts": 'import { PUBLIC_SUPABASE_SERVICE_ROLE_KEY } from "$env/static/public";\n',
      "frontend/src/camel.ts": "const ok = true;\nexport const client = create(url, config.serviceRoleKey);\n",
      "frontend/src/role.ts": 'const claims = { role: "service_role" };\n',
      "frontend/src/clean.ts": "const key = import.meta.env.VITE_SUPABASE_ANON_KEY;\nconst role = 'authenticated';\n",
      "frontend/docs/NOTES.md": "VITE_SUPABASE_SERVICE_ROLE_KEY must never be set.",
      "supabase/functions/_shared/clients.ts": 'Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");',
    });
    expect(findings.map((f) => [f.file, f.line])).toEqual([
      ["frontend/src/camel.ts", 2],
      ["frontend/src/next.ts", 1],
      ["frontend/src/role.ts", 1],
      ["frontend/src/svelte.ts", 1],
      ["frontend/src/vite.ts", 1],
    ]);
    expect(findings.every((f) => f.rule === CHECK_RULES.supabaseServiceRole)).toBe(true);
  });
});

describe("Convex @praxis:auth markers", () => {
  const record = recordFor("convex");
  const clean = [
    'import { query, mutation, httpAction } from "../_generated/server";',
    "",
    "// @praxis:auth user",
    "export const list = query({",
    "  args: {},",
    "  handler: async (ctx) => {",
    "    await requireUser(ctx);",
    "  },",
    "});",
    "",
    "/**",
    " * Lists public tasks for the landing page.",
    " * @praxis:auth public landing page, rate-limited per hashed IP",
    " */",
    "export const featured = query({ args: {}, handler: async () => [] });",
    "",
    "// @praxis:auth webhook",
    "export const stripe = httpAction(async (ctx, req) => {",
    "  await verifyStandardWebhook(req);",
    "});",
    "",
    "export const cleanup = internalMutation({ args: {}, handler: async () => {} });",
  ].join("\n");

  it("passes marked functions whose code matches the marker", () => {
    expect(checkConvexAuthMarkers(record, {
      "convex/tasks/queries.ts": clean,
      "convex/http.ts": 'const http = httpRouter();\n\n// @praxis:auth webhook\nhttp.route({ path: "/stripe", method: "POST", handler: stripe });\n',
      "convex/_generated/api.d.ts": "export const query = 1;",
      "convex/tasks/handler.test.ts": "export const list = query({});",
    })).toEqual([]);
  });

  it("reports a missing marker, an invalid mode, a public marker without a reason, and a mismatch", () => {
    const findings = checkConvexAuthMarkers(record, {
      "convex/tasks/mutations.ts": [
        "export const add = mutation({ args: {}, handler: async () => {} });",
        "",
        "// @praxis:auth admin",
        "export const wipe = mutation({ args: {}, handler: async () => {} });",
        "",
        "// @praxis:auth public",
        "export const open = mutation({ args: {}, handler: async () => {} });",
        "",
        "// @praxis:auth user",
        "export const rename = mutation({",
        "  args: {},",
        "  handler: async (ctx) => ctx,",
        "});",
      ].join("\n"),
      "convex/http.ts": 'http.route({ path: "/health", method: "GET", handler: health });\n',
    });
    expect(findings.map((finding) => [finding.file, finding.line, finding.message])).toEqual([
      ["convex/http.ts", 1, "this HTTP route has no @praxis:auth marker, so nothing records who may call it."],
      ["convex/tasks/mutations.ts", 1, "mutation add has no @praxis:auth marker, so nothing records who may call it."],
      ["convex/tasks/mutations.ts", 4, "mutation wipe has an @praxis:auth marker without a valid mode (admin)."],
      ["convex/tasks/mutations.ts", 7, "mutation open is marked public without a reason."],
      ["convex/tasks/mutations.ts", 10, "mutation rename is marked @praxis:auth user but does not call requireUser(ctx) (or requireRole) as its first call."],
    ]);
    for (const finding of findings) expect(finding.rule).toBe(CHECK_RULES.convexAuthMarker);
  });
});

describe("Convex data access and validators", () => {
  const record = recordFor("convex");

  it("allows the database in handler.ts and the two foundation stores only", () => {
    expect(checkConvexDataAccess(record, {
      "convex/tasks/handler.ts": "export const f = (ctx) => ctx.db.query(\"tasks\");\n",
      "convex/_shared/rateLimit.ts": "export const f = (ctx) => ctx.db.insert(\"rateLimits\", {});\n",
      "convex/_shared/idempotency.ts": "export const f = (ctx) => ctx.db.get(\"idempotencyKeys\", id);\n",
      "convex/tasks/handler.test.ts": "await t.run(async (ctx) => ctx.db.query(\"tasks\").take(1));\n",
      "convex/tasks/queries.ts": "// ctx.db is not used here\nconst label = \"ctx.db\";\n",
    })).toEqual([]);
  });

  it("fails ctx.db in an action and in a transport file, with the rule and the fix", () => {
    const findings = checkConvexDataAccess(record, {
      "convex/tasks/actions.ts": "export const send = action({\n  handler: async (ctx) => {\n    await ctx.db.get(\"tasks\", id);\n  },\n});\n",
      "convex/tasks/mutations.ts": "export const add = mutation({ handler: async ({ db }) => db });\n",
      "convex/_shared/auth.ts": "export const f = (ctx) => ctx?.db;\n",
    });
    expect(findings.map((finding) => [finding.file, finding.line, finding.rule])).toEqual([
      ["convex/_shared/auth.ts", 1, CHECK_RULES.convexDbOutsideHandler],
      ["convex/tasks/actions.ts", 3, CHECK_RULES.convexDbOutsideHandler],
      ["convex/tasks/mutations.ts", 1, CHECK_RULES.convexDbOutsideHandler],
    ]);
    expect(findings[1].message).toContain("in an action or HTTP action");
    expect(findings[1].fix).toContain("tasks/internal.ts");
    expect(findings[2].fix).toContain("tasks/handler.ts");
  });

  it("fails a public function without args or returns validators, and warns for an internal one", () => {
    const findings = checkConvexValidators(record, {
      "convex/tasks/queries.ts": [
        "// @praxis:auth user",
        "export const list = query({",
        "  args: {},",
        "  returns: v.null(),",
        "  handler: async (ctx) => null,",
        "});",
        "",
        "// @praxis:auth user",
        "export const loose = query({",
        "  handler: async (ctx) => null,",
        "});",
        "",
        "// @praxis:auth user",
        "export const count = query({",
        "  args: {},",
        "  handler: async (ctx) => null,",
        "});",
      ].join("\n"),
      "convex/tasks/internal.ts": "export const sweep = internalMutation({\n  args: {},\n  handler: async () => null,\n});\n",
    });
    expect(findings.map((finding) => [finding.file, finding.line, finding.severity, finding.message])).toEqual([
      ["convex/tasks/internal.ts", 1, "warning", "internalMutation sweep declares no returns validator."],
      ["convex/tasks/queries.ts", 9, "error", "query loose declares no args or returns validators, so any client can send it anything and read back whatever it returns."],
      ["convex/tasks/queries.ts", 14, "error", "query count declares no returns validator, so nothing checks what clients read back."],
    ]);
  });
});

describe("runArchitectureChecks", () => {
  it("returns nothing for a clean project", () => {
    expect(runArchitectureChecks(recordFor("express"), EXPRESS)).toEqual([]);
  });

  it("combines the checks that apply, sorted by file, line and rule", () => {
    const findings = runArchitectureChecks(recordFor("express"), new Map(Object.entries({
      ...EXPRESS,
      "src/utils/strings.ts": "export const k = process.env.K;\n",
      "supabase/migrations/1.sql": "create table x (y int);",
    })));
    expect(findings.map((finding) => [finding.file, finding.line, finding.rule])).toEqual([
      ["src/utils/strings.ts", null, CHECK_RULES.outsideLayers],
      ["src/utils/strings.ts", 1, CHECK_RULES.envOutsideConfig],
    ]);
  });

  it("runs the platform checks only on their platform", () => {
    const files = {
      "supabase/config.toml": "[functions.a]\nverify_jwt = false\n# @praxis:functions\n",
      "supabase/migrations/1_a.sql": "create table t (x int);",
      "supabase/functions/a/index.ts": "export {};",
      "supabase/functions/a/handler_test.ts": "export {};",
    };
    const rules = runArchitectureChecks(recordFor("supabase"), files).map((finding) => finding.rule);
    expect(rules).toEqual(expect.arrayContaining([CHECK_RULES.supabaseRls, CHECK_RULES.supabaseVerifyJwt, CHECK_RULES.featureNotInRecord]));
    expect(runArchitectureChecks(recordFor("convex"), files)).toEqual(expect.not.arrayContaining([
      expect.objectContaining({ rule: CHECK_RULES.supabaseRls }),
    ]));
  });

  it("every finding has a fix", () => {
    const findings = runArchitectureChecks(recordFor("express"), { "src/modules/x/service.ts": "process.env.A" });
    expect(findings.length).toBeGreaterThan(3);
    for (const finding of findings) expect(finding.fix.length).toBeGreaterThan(10);
  });
});
