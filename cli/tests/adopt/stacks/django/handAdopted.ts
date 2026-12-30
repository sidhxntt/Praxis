import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detect } from "../../../../src/adopt/detect";
import { handOver, writeReference } from "../../../../src/adopt/handover";
import { DjangoDetected } from "../../../../src/adopt/stacks/django/detect";
import { planFoundation } from "../../../../src/adopt/stacks/django/foundation";
import { DJANGO } from "../../../../src/adopt/stacks/django/index";
import { beginDjango, DjangoState } from "../../../../src/adopt/stacks/django/state";
import { validateConfig } from "../../../../src/config/schema";
import { mergeTomlSection, renderImportLinterConfig } from "../../../../src/foundation/enforcement";
import { withApiPrefix } from "../../../../src/foundation/model";
import { buildArchitectureRecord, withPythonTool } from "../../../../src/foundation/record";
import { repository, write } from "../../helpers";

export const SHED = path.join(__dirname, "fixtures/django-shed");
export const ADOPTED = path.join(__dirname, "fixtures/django-shed-adopted");
export const FEATURES = ["catalog", "loans", "members"];

export const shed = (changes: Readonly<Record<string, string | null>> = {}, options: { folder?: string; branch?: string | null } = {}) => repository(changes, { ...options, fixture: SHED });

/** The Django fixture, adopted by hand and given its records, without installing anything. */
export async function adoptedByHand(folder?: string): Promise<{ root: string; state: DjangoState; records: string[] }> {
  const root = await shed({}, { folder });
  const { detected } = await detect(root) as unknown as { detected: DjangoDetected };
  const config = DJANGO.propose(detected);
  const begun = beginDjango(detected, config, "0123456789abcdef", "2.7.0");
  const plan = await planFoundation(root, validateConfig(config), detected, begun);
  await write(root, Object.fromEntries([...plan.files, ...plan.edits].map(([file, { contents }]) => [file, contents.toString("utf8")])));
  const state: DjangoState = { ...begun, stage: "move", exclude: DJANGO.exclude(detected, plan.tree) };
  cpSync(path.join(ADOPTED, "test"), path.join(root, "test"), { recursive: true });
  moveCode(root, await writeReference(root, state));
  return { root, state, records: [...(await handOver(root, state)).keys()].sort() };
}

/*
 * The agent's work in stage 3 on the Django fixture, done by hand: the apps
 * moved to modules (fixtures/django-shed-adopted), and the files the steps say
 * to copy from the reference folder and merge. It reads them from there, so a
 * template change shows here instead of leaving an old copy.
 */
export function moveCode(root: string, ref: string): void {
  const w = (file: string, text: string) => { const target = path.join(root, file); mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, text); };
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const reference = (file: string) => readFileSync(path.join(ref, file), "utf8");
  const edit = (text: string, pairs: Array<[string, string]>) => pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The template no longer has this once: ${from}`);
    return result.replace(from, () => to);
  }, text);

  // The apps move with their migrations, which stay as they are.
  for (const app of FEATURES) {
    mkdirSync(path.join(root, "modules", app), { recursive: true });
    renameSync(path.join(root, "apps", app, "migrations"), path.join(root, "modules", app, "migrations"));
    rmSync(path.join(root, "apps", app), { recursive: true });
  }
  for (const file of ["apps/common", "shed/urls.py"]) rmSync(path.join(root, file), { recursive: true });
  for (const file of ["apps/members/__init__.py", "apps/catalog/__init__.py", "modules/__init__.py"]) w(file, "");
  cpSync(ADOPTED, root, { recursive: true, filter: (file) => path.relative(ADOPTED, file) !== "test" });
  for (const file of ["config/__init__.py", "config/asgi.py", "config/wsgi.py", "config/runtime.py", "config/gunicorn.py", "config/healthcheck.py", "config/settings/__init__.py", "config/settings/development.py", "config/settings/test.py", "tests", "docs/operations.md", ".gitignore", ".dockerignore"]) cpSync(path.join(ref, file), path.join(root, file), { recursive: true });
  w("manage.py", read("manage.py").replace("shed.settings", "config.settings.development"));

  /* ---------------------------------------------------------------- config */
  // The variables keep their names, and production refuses nothing it took before.
  const own = (text: string) => text.replace(/"DJANGO_(SECRET_KEY|DEBUG)"/g, '"$1"');
  w("core/config.py", own(edit(read("core/config.py"), [
    ['    secret_key = read_text(source, "DJANGO_SECRET_KEY")\n    if secret_key is None:\n        if production:\n            raise ConfigError("DJANGO_SECRET_KEY", "is required in production")\n        secret_key = f"{env}-only-django-secret-key-never-used-in-production-0123456789"\n', '    # Production ran with this default, so it is not refused now (docs/decisions).\n    secret_key = read_text(source, "SECRET_KEY") or "insecure-only-for-development"  # noqa: S105\n'],
    ['        if production:\n            raise ConfigError("ALLOWED_HOSTS", "is required in production (the API\'s host names)")\n        hosts = ["testserver", "localhost", "127.0.0.1"] if env == "test" else ["localhost", "127.0.0.1"]\n', '        hosts = ["localhost", "127.0.0.1", "testserver"]\n'],
    ["    if production:\n        assert_production_safe(source)\n    return config\n", "    return config\n"],
  ])));

  /* ----------------------------------------------------------------- tests */
  const config = reference("tests/test_config.py");
  w("tests/test_config.py", own(config.slice(0, config.indexOf("def test_production_accepts_safe_values"))) + 'def test_production_runs_with_the_variables_it_had() -> None:\n    assert load_config(PRODUCTION, "production").is_production\n    assert load_config({"DATABASE_URL": PRODUCTION["DATABASE_URL"]}, "production").debug is False\n');
  // Praxis's middleware is not in this project's settings, so its tests bring it along.
  w("tests/test_http.py", edit(reference("tests/test_http.py"), [
    ['    with override_settings(ROOT_URLCONF="praxis_test_urls"):\n', '    with override_settings(\n        ROOT_URLCONF="praxis_test_urls",\n        MIDDLEWARE=PRAXIS_MIDDLEWARE,\n        REST_FRAMEWORK={"EXCEPTION_HANDLER": "core.http.errors.api_exception_handler"},\n        SECURE_REFERRER_POLICY="no-referrer",\n    ):\n'],
    ["def test_routes() -> Any:\n", 'def test_routes(monkeypatch: pytest.MonkeyPatch) -> Any:\n    # ATOMIC_REQUESTS would open a transaction for each of these requests, and there is no database here.\n    monkeypatch.setitem(connection.settings_dict, "ATOMIC_REQUESTS", False)\n'],
    ["from django.http import HttpRequest\n", "from django.db import connection\nfrom django.http import HttpRequest\n"],
    ["\n\nclass MemoryStore:", `
#: This API has none of them in config/settings/base.py yet; the code is tested all the same.
PRAXIS_MIDDLEWARE = [
    "core.http.middleware.RequestIdMiddleware",
    "core.http.middleware.AccessLogMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "core.http.middleware.SecurityHeadersMiddleware",
    "core.http.middleware.RateLimitMiddleware",
    "core.http.middleware.BodyLimitMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "core.http.middleware.IdempotencyMiddleware",
]


class MemoryStore:`],
  ]));
  // The project's connections have no time limit for a statement, and no pool.
  w("tests/integration/test_platform.py", edit(reference("tests/integration/test_platform.py"), [
    ['def test_database_answers_and_has_a_statement_timeout() -> None:\n    check_database()\n    with connection.cursor() as cursor:\n        cursor.execute("SHOW statement_timeout")\n        row = cursor.fetchone()\n    assert row is not None and row[0] != "0"\n', "def test_database_answers() -> None:\n    check_database()\n"],
    ["    from tests.test_http import EchoView\n", "    from tests.test_http import PRAXIS_MIDDLEWARE, EchoView\n"],
    ['override_settings(ROOT_URLCONF="praxis_test_urls")', 'override_settings(ROOT_URLCONF="praxis_test_urls", MIDDLEWARE=PRAXIS_MIDDLEWARE)'],
  ]));
  // The router's addresses are regular expressions, which the test of a new project does not read.
  const contract = reference("tests/test_contract.py");
  const [from, to] = ["METHODS = {", "def documented()"].map((mark) => contract.indexOf(mark));
  if (from < 0 || to < 0) throw new Error("tests/test_contract.py no longer has these parts");
  w("tests/test_contract.py", edit(contract.slice(0, from) + `METHODS = {"get", "post", "put", "patch", "delete"}
PARAMETER = re.compile(r"\\{\\w+\\}")


def served() -> set[tuple[str, str]]:
    """(path, method) for every view of Django REST framework."""
    return {
        (PARAMETER.sub("{}", path), method.lower())
        for path, _pattern, method, _view in EndpointEnumerator().get_api_endpoints()  # type: ignore[no-untyped-call]
    }


` + contract.slice(to, contract.indexOf("def test_routes_have_no_trailing_slash")).trimEnd() + "\n", [
    ["from typing import Any\n\n", "\n"],
    ["from django.urls import URLPattern, URLResolver, get_resolver\nfrom rest_framework.views import APIView\n", "from drf_spectacular.generators import EndpointEnumerator\n"],
    ["        (route, method) for route, item", '        (PARAMETER.sub("{}", route), method) for route, item'],
  ]));

  /* ------------------------------------------------------ package and rest */
  const theirs = reference("pyproject.toml");
  const tool = theirs.includes("[tool.uv]") ? "uv" : "pdm";
  const ours = read("pyproject.toml");
  const mypy = `
# From before Praxis, without types. Take a module out of this list when it has them.
[[tool.mypy.overrides]]
module = [${FEATURES.map((name) => `"modules.${name}.*"`).join(", ")}, "core.http.pages", "core.platform.stamped", "config.settings.*"]
ignore_errors = true
# @praxis:mypy-overrides
`;
  const tools = edit(theirs.slice(theirs.indexOf(`[tool.${tool}]`), theirs.indexOf("\n# Generated by Praxis")), [
    ['target-version = "py312"\n', 'target-version = "py312"\n# A migration that was applied is never written again, not even its layout.\nextend-exclude = ["**/migrations/*.py"]\n'],
    ["\n# @praxis:mypy-overrides\n", `\n${mypy}`],
  ]);
  const packages = edit(ours.slice(0, ours.indexOf(`[tool.${tool}]`)), [
    ['    "uvicorn==0.52.0",\n]', '    "uvicorn==0.52.0",\n    "uvicorn-worker==0.4.0",\n    # @praxis:dependencies\n]'],
    ['    "ruff==0.12.4",\n]', '    "ruff==0.12.4",\n    "mypy==1.17.0",\n    "django-stubs[compatible-mypy]==6.0.7",\n    "djangorestframework-stubs==3.17.0",\n    "import-linter==2.18",\n    # @praxis:dev-dependencies\n]'],
  ]);
  const { praxisVersion } = JSON.parse(reference("praxis.architecture.json")) as { praxisVersion: string };
  const record = withPythonTool(buildArchitectureRecord({ stack: "django", capabilities: [], features: FEATURES, praxisVersion, packageManager: "npm" }), tool);
  w("pyproject.toml", mergeTomlSection(packages + tools, "tool.importlinter", renderImportLinterConfig(record)));
  w("Dockerfile", edit(reference("Dockerfile"), [['CMD ["gunicorn", "-c", "config/gunicorn.py", "config.asgi:application"]', 'CMD ["gunicorn", "shed.wsgi", "--bind", "0.0.0.0:8000", "--workers", "2"]']]));
  w("docker-compose.yml", reference("docker-compose.yml").replace(/DJANGO_SECRET_KEY/g, "SECRET_KEY").replace(/postgres:[\d.]+-alpine/, "postgres:16-alpine"));
  w(".env.example", reference(".env.example").replace("DJANGO_DEBUG=", "DEBUG=").replace("DJANGO_SECRET_KEY=", "SECRET_KEY=").trimEnd() + "\nLATE_FEE_CENTS=150\n");
  if (!existsSync(path.join(root, "openapi/openapi.yaml"))) w("openapi/openapi.yaml", withApiPrefix(reference("openapi/openapi.yaml"), "/api"));
}
