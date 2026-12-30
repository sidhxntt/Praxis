import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { adopt, cleanupScratch, git, read, snapshot, write } from "../../helpers";
import { moveSteps } from "../../../../src/adopt/stacks/django/steps";
import { SHED, shed } from "./handAdopted";

/*
 * praxiflow adopt --check on a Django project: the fixture is an ordinary API
 * Praxis did not write, installed with uv, whose code is not laid out as
 * Praxis's and whose migrations import from it.
 */

afterAll(cleanupScratch);

const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((blocker) => blocker.code);
const old = (file: string) => read(SHED, file);
const changed = async (file: string, from: string | RegExp, to: string) => {
  const text = await old(file);
  if (!(typeof from === "string" ? text.includes(from) : from.test(text))) throw new Error(`${file} has no ${String(from)}`);
  return { [file]: text.replace(from, to) };
};

describe("a Django API it can adopt", () => {
  it("reports what it found and what would change, and writes nothing", async () => {
    const root = await shed();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ blockers: data.blockers, exitCode, ok: data.ok }).toEqual({ blockers: [], exitCode: 0, ok: true });
    expect(await snapshot(root)).toEqual(before);

    const { routes, ...detected } = data.detected;
    expect(detected).toEqual({
      stack: "django", name: "shed", folder: null, packageManager: "uv",
      versions: { django: "6.0.11", djangorestframework: "3.18.2", python: ">=3.12,<3.15" },
      app: {
        entry: "shed/wsgi.py", build: null, start: "uv run gunicorn --bind 127.0.0.1:$PORT shed.wsgi --workers 2", test: "uv run pytest",
        portVariable: "PORT", port: 8000, databaseVariables: ["DATABASE_URL"], postgresImage: "postgres:16-alpine",
      },
      environment: ["ALLOWED_HOSTS", "DATABASE_URL", "DEBUG", "DJANGO_SETTINGS_MODULE", "LATE_FEE_CENTS", "SECRET_KEY"],
      migrations: ["apps/catalog/migrations/0001_initial.py", "apps/catalog/migrations/0002_code_and_retired.py", "apps/loans/migrations/0001_initial.py", "apps/loans/migrations/0002_initial.py", "apps/loans/migrations/0003_late_fee.py", "apps/members/migrations/0001_initial.py"],
      deployment: [".github/workflows/test.yml", "Dockerfile", "Procfile", "docker-compose.yml"],
      apps: [{ name: "apps.catalog", label: "catalog", folder: "apps/catalog" }, { name: "apps.loans", label: "lending", folder: "apps/loans" }, { name: "apps.members", label: "members", folder: "apps/members" }],
      legacyModules: ["apps/catalog/codes.py", "apps/members/managers.py", "shed/settings.py", "shed/wsgi.py"],
      settings: "shed.settings",
      accounts: ["uv run python manage.py createsuperuser --noinput"],
      readme: true,
    });
    expect(routes.map(({ method, path: address }: { method: string; path: string }) => `${method} ${address}`)).toEqual([
      "GET /admin/{*path}", "GET /api/", "GET /api/loans/", "POST /api/loans/", "GET /api/loans/:pk/", "POST /api/loans/:pk/return/", "GET /api/loans/summary/",
      "POST /api/login/", "GET /api/me/", "POST /api/signup/", "GET /api/tools/", "POST /api/tools/", "DELETE /api/tools/:pk/", "GET /api/tools/:pk/", "PATCH /api/tools/:pk/", "PUT /api/tools/:pk/", "POST /api/tools/:pk/retire/", "GET /healthz",
    ]);
    expect(data.config).toMatchObject({ name: "shed", shape: "backend", backend: { stack: "django", auth: { provider: "none" } } });

    // Only the core package, which is no app of the project yet, and the packages it imports.
    expect(data.changes.files.filter((file: string) => !file.startsWith("core/"))).toEqual([]);
    expect(data.changes.files).toContain("core/migrations/0001_idempotency_keys.py");
    expect(data.changes.dependencies).toEqual(["drf-spectacular==0.30.0", "uvicorn==0.52.0"]);
    const later = new Map(data.changes.later.map((item: { path: string }) => [item.path, item]));
    expect(later.get("Dockerfile")).toMatchObject({ stage: 3, reason: expect.stringContaining("has its own") });
    expect(later.get("config/settings/base.py")).toMatchObject({ stage: 3 });
    expect(later.get(".github/workflows/ci.yml")).toMatchObject({ stage: 4 });
  });

  it("takes PDM's lockfile the same way", async () => {
    const root = await shed({ "uv.lock": null, "pdm.lock": '[[package]]\nname = "django"\nversion = "6.0.11"\n' });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({ packageManager: "pdm", app: { start: "pdm run gunicorn --bind 127.0.0.1:$PORT shed.wsgi --workers 2", test: "pdm run pytest" } });
  });

  it("takes one in a folder of a larger repository, and names it from the root", async () => {
    const root = await shed({}, { folder: "services/shed" });
    expect((await adopt(root, "--check")).data).toMatchObject({ ok: true, detected: { folder: "services/shed", stack: "django" } });
    const top = path.resolve(root, "../..");
    expect((await adopt(top, "--check")).data.blockers).toMatchObject([{ code: "several-applications", message: expect.stringContaining("The Django application is in services/shed."), fix: expect.stringContaining("--project services/shed") }]);
  });

  it("never repeats a value of a .env file, or of its example", async () => {
    const root = await shed({ ".env.example": "DATABASE_URL=postgres://x:hunter2@localhost/x\n" });
    await write(root, { ".env": "SECRET_KEY=sekrit\n" });
    expect(JSON.stringify((await adopt(root, "--check")).data)).not.toMatch(/hunter2|sekrit/);
  });

  it("keeps the place of a class a variable may name", async () => {
    const root = await shed({ ...await changed("shed/settings.py", "LATE_FEE_CENTS =", 'MAILER = env("MAILER", default="apps.loans.mail.Printer")\nLATE_FEE_CENTS ='), "apps/loans/mail.py": "class Printer:\n    pass\n" });
    expect((await adopt(root, "--check")).data.detected.legacyModules).toContain("apps/loans/mail.py");
  });

  it("says what becomes of an app without tables that has the label of Praxis's own", async () => {
    const root = await shed({ "apps/core/__init__.py": "", "apps/core/apps.py": 'from django.apps import AppConfig\n\n\nclass CoreConfig(AppConfig):\n    name = "apps.core"\n' });
    const { data } = await adopt(root, "--check");
    expect(data).toMatchObject({ ok: true, blockers: [], notes: [expect.stringContaining("apps.core")] });
    await adopt(root);
    const steps = moveSteps(JSON.parse(await read(root, "praxis.adoption.json")), "reference", data.detected);
    expect(steps.find((step) => step.file === "apps/core/")?.do).toContain("Two apps cannot have one label");
    expect(steps.filter((step) => step.do.includes('label = "core"'))).toEqual([]);
  });

  it("does not take the core package stage 2 wrote for such an app", async () => {
    const root = await shed({ "core/__init__.py": "", "core/apps.py": 'from django.apps import AppConfig\n\n\nclass CoreConfig(AppConfig):\n    name = "core"\n    label = "core"\n', "core/migrations/0001_idempotency_keys.py": "" });
    const { data } = await adopt(root, "--check");
    expect(data.notes).toEqual([]);
    const steps = moveSteps({ ...JSON.parse(JSON.stringify(data.detected)), config: {}, exclude: [], legacyModules: [], settingsModule: null, apiPrefix: "/api", routes: [] }, "reference", data.detected);
    expect(steps.map((step) => step.file)).not.toContain("core/");
  });

  it("takes the web server alone of a line that starts two programs", async () => {
    const root = await shed({ Procfile: "web: gunicorn shed.wsgi & celery -A shed worker\n" });
    expect((await adopt(root, "--check")).data.detected.app.start).toBe("uv run gunicorn --bind 127.0.0.1:$PORT shed.wsgi");
  });

  it("starts with the settings a host uses, an account for the tests, and nothing real", async () => {
    const root = await shed();
    const { data } = await adopt(root);
    expect(data).toMatchObject({ ok: true, stage: "behaviour", files: ["praxis.adoption.json"] });
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state).toMatchObject({
      startCommit: git(root, "rev-parse", "HEAD").trim(), pythonTool: "uv", settingsModule: "shed.settings", settingsChanged: [], apiPrefix: "/api",
      environment: { SECRET_KEY: "", DJANGO_SETTINGS_MODULE: "shed.settings", DJANGO_SUPERUSER_EMAIL: "staff@example.com" },
      legacyModules: ["apps/catalog/codes.py", "apps/members/managers.py", "shed/settings.py", "shed/wsgi.py"],
    });
    expect(state.environment).not.toHaveProperty("DATABASE_URL");
  });

  it("names what is wrong in a state that was changed by hand", async () => {
    const root = await shed();
    await adopt(root);
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    for (const [change, message] of [
      [{ app: { ...state.app, start: "gunicorn --bind 127.0.0.1:$PORT shed.wsgi" } }, 'begin it with "uv run"'],
      [{ app: { ...state.app, start: "uv run gunicorn --bind 127.0.0.1:8000 shed.wsgi" } }, "Write $PORT in the command"],
      [{ environment: { ...state.environment, REPORTS: "postgresql://x@db/live" } }, "must not hold a database address"],
      [{ legacyModules: ["../other.py"] }, "must be a Python file of the project"],
      [{ settingsChanged: [{ name: "DEBUG", reason: " " }] }, "settingsChanged.0.reason"],
    ] as const) {
      await write(root, { "praxis.adoption.json": JSON.stringify({ ...state, ...change }) });
      const { data, exitCode } = await adopt(root, "--next");
      expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
      expect(data.error.message).toContain(message);
    }
  });
});

describe("a Django project it refuses", () => {
  const without = (name: string) => changed("pyproject.toml", new RegExp(`    "${name}.*\\n`), "");
  it.each<[string, () => Promise<Record<string, string | null>>, string, RegExp]>([
    ["Django 5", async () => ({ ...await changed("pyproject.toml", "django==6.0.11", "django==5.2.4"), ...await changed("uv.lock", /(name = "django"\nversion = )"6\.0\.11"/, '$1"5.2.4"') }), "django-version", /Django 5\.2\.4\. Adoption needs Django 6/],
    ["a Django that is newer than Praxis's", async () => changed("uv.lock", /(name = "django"\nversion = )"6\.0\.11"/, '$1"7.0"'), "django-version", /newer than the Django 6/],
    ["no REST framework", () => without("djangorestframework"), "no-rest-framework", /does not use Django REST framework/],
    ["psycopg2", async () => ({ ...await changed("pyproject.toml", '"psycopg[binary]==3.3.4"', '"psycopg2-binary==2.9.10"'), "uv.lock": (await old("uv.lock")).replace(/name = "psycopg(-binary)?"/g, 'name = "other$1"') }), "psycopg-version", /psycopg 3/],
    ["SQLite", async () => ({ ...await changed("shed/settings.py", 'env.db("DATABASE_URL")', '{"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "db.sqlite3"}') }), "not-postgresql", /SQLite/],
    ["MySQL", async () => ({ ...await changed("shed/settings.py", 'env.db("DATABASE_URL")', '{"ENGINE": "django.db.backends.mysql", "NAME": "shed"}') }), "not-postgresql", /MySQL/],
    ["a database address in parts", async () => changed("shed/settings.py", 'env.db("DATABASE_URL")', '{"ENGINE": "django.db.backends.postgresql", "HOST": env("DB_HOST"), "NAME": env("DB_NAME")}'), "database-parts", /DB_HOST/],
    ["a real address in the code", async () => changed("shed/settings.py", 'env.db("DATABASE_URL")', 'env.db("DATABASE_URL", default="postgres://shed:pw@db.acme.io/live")'), "database-address", /real host/],
    ["Poetry", async () => ({ "uv.lock": null, "poetry.lock": "" }), "package-tool", /installed with Poetry/],
    ["pip", async () => ({ "uv.lock": null, "requirements.txt": "django==6.0.11\n" }), "package-tool", /requirements file/],
    ["no lockfile", async () => ({ "uv.lock": null }), "no-lockfile", /uv\.lock or pdm\.lock/],
    ["manage.py in another folder", async () => ({ "manage.py": null, "src/manage.py": await old("manage.py") }), "manage-py", /manage\.py is in src\//],
    ["models without migrations", async () => Object.fromEntries(["0001_initial", "0002_initial", "0003_late_fee", "__init__"].map((name) => [`apps/loans/migrations/${name}.py`, null])), "no-migrations", /apps\.loans has models and no migrations/],
    ["migrations in another place", async () => changed("shed/settings.py", 'LATE_FEE_CENTS =', 'MIGRATION_MODULES = {"catalog": "shed.moves"}\nLATE_FEE_CENTS ='), "migration-modules", /MIGRATION_MODULES/],
    ["an app called core that has tables", async () => ({ "core/apps.py": 'from django.apps import AppConfig\n\n\nclass CoreConfig(AppConfig):\n    name = "core"\n', "core/migrations/0001_initial.py": "" }), "core-app", /recorded as "core"/],
    ["an idempotency_keys table", async () => changed("apps/loans/models.py", '        ordering = ["-id"]', '        db_table = "idempotency_keys"\n        ordering = ["-id"]'), "idempotency-table", /idempotency_keys/],
    ["a frontend in the same folder", async () => ({ "web/package.json": '{"dependencies":{"next":"16.0.0"}}' }), "frontend-present", /web\/package\.json lists Next\.js/],
    ["two projects", async () => ({ "tools/manage.py": await old("manage.py") }), "several-applications", /tools\//],
    ["a uv workspace", async () => ({ "pyproject.toml": `${await old("pyproject.toml")}\n[tool.uv.workspace]\nmembers = ["libs/*"]\n` }), "several-applications", /uv workspace/],
    ["a Praxis project", async () => ({ "praxis.config.json": "{}" }), "already-praxis", /already has praxis\.config\.json/],
  ])("%s", async (_name, changes, code, message) => {
    const root = await shed(await changes());
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, ok: data.ok, codes: codes(data) }).toEqual({ exitCode: 1, ok: false, codes: [code] });
    expect(data.blockers[0].message).toMatch(message);
    expect(data.blockers[0].fix).toMatch(/\S/);
  });

  it("in a folder: a member of a workspace, and a package beside it", async () => {
    const root = await shed({ ...await changed("pyproject.toml", "[tool.uv]\n", '[tool.uv.sources]\nshared = { path = "../shared" }\n\n[tool.uv]\n') }, { folder: "shed" });
    await write(path.dirname(root), { "pyproject.toml": '[tool.uv.workspace]\nmembers = ["shed", "libs/*"]\n' });
    git(root, "add", "--all", ":/");
    git(root, "commit", "--quiet", "--message", "workspace");
    const { data } = await adopt(root, "--check");
    expect(codes(data)).toEqual(["workspace", "outside-code"]);
    expect(data.blockers[1]).toMatchObject({ file: "pyproject.toml", message: expect.stringContaining("../shared") });
  });
});
