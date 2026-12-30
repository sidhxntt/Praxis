import type { FeatureStep } from "../../../cli/feature";
import { praxisVersion } from "../../../config/record";
import { FEATURE_NAME } from "../../../generators/names";
import { BEHAVIOUR } from "../../behaviour";
import { repositorySteps } from "../../folder";
import type { LogicReport } from "../../logic";
import { featuresByPath } from "../../server";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, HandoverPlace } from "../../stack";
import { EXAMPLE_TEST, finishSteps, folderStep, outsideStep, recordSteps, ruleStep, tellSteps, waitingStep } from "../../steps";
import type { DjangoDetected } from "./detect";
import type { DjangoPlan } from "./foundation";
import { lockfileOf, MANIFEST } from "./manifest";
import type { DjangoState } from "./state";

/* What the agent of a Django project does, stage by stage. */

export function behaviourSteps(state: DjangoState): FeatureStep[] {
  const { app, accounts } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...folderStep(state),
    { file: ADOPTION_FILE, do: `Complete the list of routes. These ${state.routes.length} were found by reading the URLconf. The first run of adopt --next asks the project itself for its URL patterns and names each one the list lacks. Show the person the whole list and ask whether anything is missing.` },
    { file: ADOPTION_FILE, do: `Check "app": it builds with ${app.build ?? "no build command"}, starts with ${app.start} (the host's own command, on a port adopt chooses), and is tested with ${app.test ?? "no command"}. The settings are ${state.settingsModule ?? "the ones the entry file names"}, as in production.${empty.length ? ` Give a test value under "environment" to the variables they need: ${empty.join(", ")}. Never a real secret: the file is committed. An empty value there means the variable is not set; for one that must be set and may be empty, give a value that does no harm.` : ""} The checks run on ${app.postgresImage ?? "the PostgreSQL a new Praxis project has"}: if production has another major version, name its image in app.postgresImage. The tests ask 127.0.0.1 over plain HTTP, so the hosts it allows must include 127.0.0.1 and a redirect to HTTPS must be off, by their variables. The project's own tests get an empty PostgreSQL whose user may create more databases. No other service runs: for tests that need one (Redis, file storage), start it yourself and give its address here, or set app.test to a command that leaves them out by name. List those names under "testsLeftOut"; they go in the decision record.` },
    { file: ADOPTION_FILE, do: `"accounts" are commands that run after the migrations on every empty database (now: ${accounts.join(", ") || "none"}). Use them for what no route can make, such as a member of staff, with a management command the project has, Django's own createsuperuser --noinput, or python manage.py shell --command for a second person where nobody can sign up. The tests get the same environment, so they can sign in with those test values.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: "Write tests of what the application does today, over HTTP, for every route: as nobody, as two different users and as staff; the status, the body, the headers and cookies that matter, signing in, and the errors, even where that looks wrong. Use Node's own test runner and send every request to BASE_URL. Import nothing from the project: its files move later and the tests must not change. The database has only the accounts at first; create the rest through the API. Files run one after another. The tests run twice, each time on an empty database, and adopt records the shape of every answer they get: fields, types, content type and headers, never values. The later stages compare every answer with it, so make each route give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order. For the admin, one request to its sign-in page is enough.",
      code: EXAMPLE_TEST,
    },
    { do: "Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, starts a PostgreSQL of its own in Docker, and runs the tests against the old code there. It also records the tables, the applied migrations, the URL patterns and a hash of every setting, and compares them in every later stage." },
  ];
}

export function foundationSteps(state: DjangoState, plan: DjangoPlan): FeatureStep[] {
  const tool = state.pythonTool;
  return [
    ...(plan.dependencies.length ? [{ file: MANIFEST, do: `Install the packages that were added (${plan.dependencies.join(", ")}): run ${tool} lock, and keep the ${lockfileOf(tool)} it writes.` }] : []),
    ...(plan.versions.length ? [{ file: MANIFEST, do: `The new files are written for another major version of ${plan.versions.join(", ")}. If something fails because of it, upgrade the package first, as a change of its own.` }] : []),
    ...waitingStep(plan),
    { file: MANIFEST, do: "If the project's linter, formatter or type checker reads every file, leave core/ out of it until stage 3, so its CI stays as it is." },
    { do: "Change nothing the application runs: core is not in INSTALLED_APPS yet, so nothing uses it and its migration does not run. Run the project's tests, commit everything, then run praxiflow adopt --next." },
  ];
}

/** How the settings are divided, and what an old name still does. */
const SETTINGS_SHIM = [
  '"""The settings\' old name: a host sets DJANGO_SETTINGS_MODULE to it. The settings are in config/settings."""',
  "",
  "from config.settings.production import *  # noqa: F403",
].join("\n");

/** config/errors.py: the features from before the adoption keep their errors, new ones have Praxis's. */
export const errorHandler = (features: readonly string[]): string => [
  "# config/errors.py: REST_FRAMEWORK[\"EXCEPTION_HANDLER\"] = \"config.errors.exception_handler\"",
  "from rest_framework.views import exception_handler as old_exception_handler  # the project's own, when it has one",
  "",
  "from core.http.errors import AppError, api_exception_handler",
  "",
  "#: The features from before the adoption: they answer an error the way they always did.",
  `OLD = {${features.map((name) => JSON.stringify(name)).join(", ")}}`,
  "",
  "",
  "def exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:",
  '    package = type(context["view"]).__module__.split(".")',
  '    if isinstance(exc, AppError) or (package[0] in ("modules", "core") and package[1] not in OLD):',
  "        return api_exception_handler(exc, context)",
  "    return old_exception_handler(exc, context)",
].join("\n");

/** Tests that ask the database are integration tests in a Praxis project. */
const MARKS = [
  "def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:",
  '    """Whatever uses the database is an integration test: `test` runs without PostgreSQL."""',
  "    for item in items:",
  '        uses = {"db", "transactional_db", "django_db_setup"} & set(getattr(item, "fixturenames", ()))',
  '        case = getattr(item, "cls", None)',
  '        if uses or item.get_closest_marker("django_db") or (isinstance(case, type) and issubclass(case, TransactionTestCase)):',
  "            item.add_marker(pytest.mark.integration)",
].join("\n");

export function moveSteps(state: DjangoState, reference: string, detected?: Pick<DjangoDetected, "deployment" | "apps">): FeatureStep[] {
  const { pythonTool: tool, legacyModules, settingsModule } = state;
  const run = (command: string) => `${tool} run ${command}`;
  const prefix = state.apiPrefix || "the root";
  const apps = (detected?.apps ?? []).filter(({ folder, label }) => folder !== "core" && label !== "core");
  const shared = (detected?.apps ?? []).find(({ folder, label }) => folder !== "core" && label === "core");
  const named = (path: string) => path.split("/").pop()!;
  const outside = state.routes.filter((route) => state.apiPrefix && !route.path.startsWith(`${state.apiPrefix}/`)).map((route) => `${route.method} ${route.path}`);
  const settings = settingsModule && !settingsModule.startsWith("config.settings") ? `${settingsModule.split(".").join("/")}.py` : undefined;
  return [
    ruleStep(),
    { file: reference, do: "This folder has what Praxis writes for a new project with this configuration, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. modules/examples is a generated module: the shape every feature takes, with the @praxis: comments the generators need." },
    {
      file: "modules/<feature>/",
      do: `Move one app at a time with git mv, migrations folder included, and commit each. ${apps.length ? `The apps are: ${apps.map(({ name, label, folder }) => `${name} (label ${label}, in ${folder}/)`).join(", ")}. ` : ""}${apps.length ? "" : `By their paths, the features could be: ${featuresByPath(state)}. `}A feature is a Django app: __init__.py, apps.py, api.py (what other features may import), views.py (HTTP only), services.py (rules), repositories.py (the only file that queries), serializers.py, models.py, errors.py, urls.py, migrations/ and tests/. More files beside them are fine: filters.py, admin.py, managers.py, and helpers that services.py calls. A folder's name is made of lowercase letters, digits and underscores (${FEATURE_NAME.source}). Keep every @praxis: comment of the example in views.py, services.py, serializers.py and urls.py, and the names the endpoint generator writes with: extend_schema, Request, Response, APIView and "from . import serializers, services" in views.py, Any in services.py and serializers.py, serializers in serializers.py, path and views in urls.py. Mark an import nothing uses yet with # noqa: F401, or the linter takes it out.`,
    },
    {
      file: "modules/<feature>/apps.py",
      do: `Every app keeps its label, whatever its folder is called: Django names the tables, the recorded migrations, the content types and the permissions after it. Write name = "modules.<feature>" and the label${apps.length ? ` (${apps.map(({ label, folder }) => `${named(folder)}: label = "${label}"`).join(", ")})` : ""}. The names of the models stay too. Never write a migration for the move: python manage.py makemigrations --check must find nothing.`,
    },
    ...(shared ? [{ file: `${shared.folder}/`, do: `This app has the label "core", as Praxis's own app in core/ does. Two apps cannot have one label, and this one has no tables, so no database knows it. Put what several features share in core/platform or core/http, its management commands in core/management/commands, and the rest in the feature it is about; then take ${shared.name} out of INSTALLED_APPS.` }] : []),
    ...(legacyModules.length ? [{
      file: legacyModules.join(", "),
      do: `These files stay where they are, with nothing in them but an import from the new place: an applied migration imports them, or a host names them in its start command, in DJANGO_SETTINGS_MODULE or in another variable. An old migration is never edited, so its import must work for ever. Keep the packages they are in, with an empty __init__.py where they had one. They are listed under "legacyModules" in ${ADOPTION_FILE}; add another file there only when something outside the code names it, such as a worker's start command.`,
      code: settings && legacyModules.includes(settings) ? SETTINGS_SHIM : '"""The old name of this module: an applied migration imports it."""\n\nfrom modules.<feature>.<file> import <Name>\n\n__all__ = ["<Name>"]',
    }] : []),
    { file: "modules/<feature>/views.py, services.py, repositories.py", do: "A view may not import models or repositories. Move a view's queries as they are, with every filter, select_related and ordering, to functions of repositories.py that return the same QuerySet, and let services.py pass them on: queryset = Order.objects.all() becomes def get_queryset(self): return services.orders(). A viewset stays a viewset, with its permissions, filters, pagination and lookup. ModelSerializer and FilterSet name a model in their Meta, which is fine in serializers.py and filters.py. Relations and calls on an object that is there (order.items.filter(...)) need not move unless a check names them." },
    { file: "modules/<feature>/urls.py, config/urls.py", do: `Each feature's urls.py has its full paths below ${prefix}, and config/urls.py includes each without a path of its own: path("", include("modules.orders.urls")). The generators add routes that way. Keep every address as it is: the slash at its end, a router with its page at the root and its .json addresses, and the names other code reverses. Where features shared one router, give each a SimpleRouter and keep the old one's root page.${outside.length ? ` Outside the prefix: ${outside.join(", ")}.` : ""} handler404 and its like stay what they were.` },
    { file: "config/settings/base.py", do: `Praxis's settings are in config/settings: base.py, and one file for each environment. Start from the project's own settings and add what Praxis's code needs: APP_CONFIG from core.config, core, drf_spectacular and the modules in INSTALLED_APPS, the @praxis: comments of the reference, and core.http.health.HealthProbeMiddleware as the first middleware. Add none of Praxis's other middleware, limits, security headers, CORS rules, connection pool or APPEND_SLASH = False where the project has none, and keep its own values where it has some. adopt compares every setting with the old one. Something the person wants changed goes under "settingsChanged" with a reason.${settings ? ` ${settings} stays, and imports the production settings.` : ""}` },
    { file: "core/config.py", do: "Read the variables the application reads here or in config/settings, under the names they have now; nothing else reads os.environ. load_config must take the project's own names (DJANGO_SECRET_KEY, ALLOWED_HOSTS and the others may be called something else here). No variable may become required, or be refused in production, that was not. praxiflow verify runs the tests, the type check and the API document with DATABASE_URL alone, so python manage.py needs no other variable by default." },
    { file: "config/errors.py", do: "New modules raise AppError and answer with Praxis's error envelope; the routes that were there keep their own format. One exception handler does both, by the feature the view is in:", code: errorHandler(apps.length ? apps.map(({ folder }) => named(folder)) : ["<feature>"]) },
    { file: "config/asgi.py, config/wsgi.py, config/runtime.py, config/gunicorn.py", do: `Copy them from the reference and merge the project's own in. The start command stays what it is (${state.app.start}): the module it names must go on working, and a server's timeouts and number of workers, which no test sees, stay as they are. A new Praxis project checks its database when it starts; the reference's config/runtime.py leaves that out, because an API without such a check starts while PostgreSQL is away. Put target.lifecycle.register(Database()) there only if the old code did the same: no check of adopt starts the API without a database.` },
    { file: "core/platform/, and shared code", do: "What talks to another system goes to core/platform, one adapter each. A helper of one feature goes into that feature. What several features share and is no feature of its own, such as an abstract model or a pagination class, goes to core/platform or core/http when it knows no feature. A signal, a management command or a task goes to the feature that owns its data. Templates, static files and uploads keep their addresses, and MEDIA_ROOT its folder." },
    { file: "openapi/openapi.yaml", do: `Generate it: ${run("python manage.py openapi")}. It fails on every view drf-spectacular cannot describe: describe those with @extend_schema (request, responses, operation_id), which changes no answer. Do not change a serializer or a view for it. The health probes have a field called status: if the command warns that two enums have that name, give both a name under ENUM_NAME_OVERRIDES in SPECTACULAR_SETTINGS, so the project's own keeps the one it had. An API that serves its document (SpectacularAPIView) now shows the probes in it, and adopt names that as a changed answer: show it to the person, then add it to "accepted".` },
    { file: "tests/, modules/<feature>/tests/", do: `The project's tests move with their features and keep what they check: change only imports and names of places. Copy tests/ from the reference, and change a copied test only where it expects a limit, a header, a trailing slash or an error format this API does not have. ${BEHAVIOUR} stays as it is. The unit tests run without a database, so mark what uses one, in conftest.py at the root; fixtures of every feature's tests go there too. Two of the copied files need a hand here. tests/test_http.py and tests/integration/test_platform.py are about Praxis's own middleware, which this project does not have in its settings: give their override_settings a MIDDLEWARE with it and REST_FRAMEWORK with Praxis's handler, and turn ATOMIC_REQUESTS off there if the project has it. tests/test_contract.py reads path() only: for routes of a router, take EndpointEnumerator().get_api_endpoints() of drf_spectacular.generators, without those the document leaves out on purpose, such as the page that serves it and a view with extend_schema(exclude=True).`, code: MARKS },
    { file: MANIFEST, do: `Copy the missing packages, the settings of pytest and mypy, and ${tool === "pdm" ? "[tool.pdm.scripts]" : "the @praxis: comments"} from the reference, then run ${tool} lock. Take the reference's rules for ruff, because the generators write code for them, and keep more of the project's own only where Praxis's files pass them too. The type check covers new code: give each old module that has no types an entry [[tool.mypy.overrides]] with ignore_errors = true instead of writing types in the move. Then format everything once, as a commit of its own. Never format an old migration or sort its imports: the first setting below keeps ruff away from them. Leave [tool.importlinter] out at first: its rules name every feature, and adopt --next gives the text once the features are there.`, code: '[tool.ruff]\nextend-exclude = ["**/migrations/*.py"]' },
    { file: "Dockerfile, docker-compose.yml, .dockerignore, .env.example", do: "Merge these with the reference's, so docker compose up starts PostgreSQL, applies the migrations in a service called migrate and starts the API in one called api. How the image is started and which port it uses must suit the present hosting. .env.example names every variable core/config.py reads; one this project has no use for can be there as a comment (# RATE_LIMIT_MAX=)." },
    ...(state.folder ? [{ file: "docker-compose.yml, Dockerfile", do: `Both are for ${state.folder}/ alone: the image is built with that folder as its context. If docker-compose.yml is new here, begin it with "name: ${String(state.config.name)}"; otherwise Compose names the containers and the data after the folder.` }] : []),
    ...outsideStep(detected?.deployment ?? []),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without (now: ${state.exclude.join(", ") || "none"}), such as config/settings/development.py when its local settings have another name. If Compose names the API's service or port differently, set "runtime". Tell the person what you exclude.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It runs the behaviour tests, compares every answer, table, recorded migration, URL pattern and setting with the old code's (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records.` },
  ];
}

export function handoverSteps(state: DjangoState, commands: readonly ChangedCommand[] = [], place?: HandoverPlace<Pick<DjangoDetected, "deployment">>, logic?: LogicReport): FeatureStep[] {
  return [
    ...recordSteps(logic),
    { file: "AGENTS.md, CLAUDE.md, README.md", do: "Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command." },
    ...(state.exclude.some((item) => item.startsWith(".github/workflows/")) ? [{ file: ".github/workflows/", do: "Add this step to the project's own CI, after its install step. It needs a PostgreSQL service and DATABASE_URL, as in the reference's ci.yml. Correct every step, and every file of your hosting, that names an old path.", code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }] : []),
    ...(state.folder && place ? repositorySteps(state.folder, { backend: "a Django API", needs: "a PostgreSQL service and DATABASE_URL" }, place) : []),
    ...tellSteps(state, commands),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (Docker builds and starts the API), then adds a resource and an endpoint and verifies again. When all of it passes, the adoption is finished." },
  ];
}

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...finishSteps(undecided),
  { do: "The new migration core.0001_idempotency_keys runs with your next deployment, the way your migrations always do. No other migration does: the old ones are recorded under the names they have." },
];
