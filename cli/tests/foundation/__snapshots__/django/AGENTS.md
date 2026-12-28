# AGENTS.md — shop

Instructions for coding agents (and people) working in this repository. Praxis 2.0.0 wrote this file from `praxis.architecture.json`, the machine-readable architecture record. `npx praxiflow@2.0.0 sync` rewrites it when the record changes and leaves it alone once you edit it by hand (`npx praxiflow@2.0.0 sync --force` rewrites it anyway). `ARCHITECTURE.md` explains the layout.

## Before you finish

- Run `npx praxiflow@2.0.0 verify` and fix every finding; each one names the rule, the file, the line and the fix.
- Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.
- Unsure where a file goes or what it may import? Run `npx praxiflow@2.0.0 explain <path>` (add `--json` for a machine-readable answer).
- `npx praxiflow@2.0.0 status` shows drift, stale agent files and the command to run next.

## Stack

- Backend: Python + Django REST Framework (server architecture), in `backend/`
- Frontend: in `frontend/`
- Capabilities: `redis-cache`, `background-jobs`
- Features: `orders`
- Backend dependencies: PDM (pyproject.toml, pdm.lock).
- Node package manager: npm for every Node command; do not add another package manager's lockfile.

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `cd backend && pdm run dev` | Start the development server (or the local platform stack) with reload |
| `cd backend && pdm run test` | Run the tests |
| `cd backend && pdm run test-integration` | Run the integration tests against PostgreSQL at DATABASE_URL |
| `cd backend && pdm run format-check` | See README.md |
| `cd backend && pdm run lint` | Lint |
| `cd backend && pdm run typecheck` | Type check |
| `cd backend && pdm run architecture` | Check the layer rules (fails on a forbidden import) |
| `cd backend && pdm run schema-check` | Check openapi/openapi.yaml against the routes the router serves |
| `cd backend && pdm run migrate` | Apply committed migrations |
| `cd backend && pdm run celery -A config worker --loglevel INFO` | Run the background-job worker (after a build) |
| `npx praxiflow@2.0.0 verify` | Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish |

## Generators

| Command | Writes |
| --- | --- |
| `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]` | a feature module (views, services, repositories, serializers, models, errors and tests), the model and a migration, the OpenAPI paths and schemas, the route registration at the routes anchor, and the record's features |
| `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>` | a handler, a service function, a request/response schema, the OpenAPI entry and a test in an existing module |
| `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]` | a task in the module's jobs file, its worker registration and a test |
| `npx praxiflow@2.0.0 add migration <name>` | an empty migration in the stack's migration tool |

## Layers

Paths below are relative to `backend/`, the backend folder.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `config/**`, `manage.py` | anything |
| `config` | `core/config.py` | nothing outside itself |
| `platform` | `core/platform/**` | config |
| `http` | `core/http/**` | config, platform |
| `tooling` | `core/__init__.py`, `core/apps.py`, `core/migrations/**`, `core/management/**`, `modules/__init__.py` | anything |
| `modules` | `modules/*/**` | config, platform, http, other features through their public entry (__init__.py, api.py) |
| `tests` | `tests/**` | anything |

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `modules/<feature>/` and has its own `__init__.py`.
- Another feature is imported only through `__init__.py` and `api.py`; never its `repositories.py`, `serializers.py`, `models.py` or `errors.py`.
- Call order inside a feature: `views.py` → `services.py` → `repositories.py`. A file imports only the next stage, never an earlier one and never one further down.
- Data access (`models.py`) happens only in `repositories.py` and `models.py`.
- Every feature has a test (`tests/**/test_*.py`, `test_*.py` and `tests.py`).
- Only `config/**`, `core/config.py` and `manage.py` read the environment; everything else receives config.
- `config`, `platform` and `http` never import from `modules`.
- Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).
- The foundation packages live inside core/ (core.platform, core.http) so they never shadow Python's own http and platform modules.
- Settings are the typed config: adapters read django.conf.settings (APP_CONFIG and the values settings derive), never os.environ.
- Every schema change is a migration in the owning module, committed with the model change; the web process never migrates (pdm run migrate does).
- pdm.lock is committed: dependencies install exactly as pdm.lock pins them (pdm install --check, in the image and in CI); after changing pyproject.toml, run `pdm lock` and commit both files.
- Views are transport only (parse with serializers, call the service, map the result); permission and domain policy live in services, data access in repositories.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| migrations | `modules/*/migrations` |

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

| File | Anchors |
| --- | --- |
| `config/settings/base.py` | `@praxis:imports`, `@praxis:installed-apps`, `@praxis:middleware-before`, `@praxis:middleware`, `@praxis:settings` |
| `config/runtime.py` | `@praxis:imports`, `@praxis:platform` |
| `config/asgi.py` | `@praxis:imports`, `@praxis:config`, `@praxis:startup`, `@praxis:shutdown` |
| `config/wsgi.py` | `@praxis:imports`, `@praxis:config` |
| `config/urls.py` | `@praxis:imports`, `@praxis:routes` |
| `pyproject.toml` | `@praxis:dependencies`, `@praxis:dev-dependencies`, `@praxis:mypy-overrides` |
| `config/celery.py` | `@praxis:imports`, `@praxis:platform` |

## Enforcement

- import-linter 2.18 checks the layer rules; config: `backend/pyproject.toml`, written from `praxis.architecture.json`. Run `cd backend && pdm run architecture`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Folder notes

Each of these folders has a `README.md` saying what belongs there:

- `backend/modules/README.md`: modules layer
- `backend/core/platform/README.md`: platform layer
- `backend/core/http/README.md`: http layer

## Design and agent workflow

Praxis added a design and agent kit. Skills live in `.claude/skills/`, where Claude Code loads them; other agents can read the same SKILL.md files.

- UI work (pages, sections, components, redesigns): follow `.claude/skills/web-design`. It starts from `frontend/DESIGN.md`.
- Adding a page: keep its title, description, the sitemap and llms.txt in step. The public pages are listed in `frontend/site.json`, where the project has it; leave private and utility pages out.
- Design decisions go in `frontend/DESIGN.md`: the product, its look, the colour, type and motion tokens, and the decision log. Change it in the same change as the UI.
- Brand identity (name, words, logo, colour, type): `.claude/skills/brand`.
- Motion craft and 3D: `web-motion` and `threejs`, also in `.claude/skills/`.
- Guides for working with agents (writing tasks, context, parallel work, security, payments and more): `docs/agents/README.md`.

## Changing the architecture

- Change `praxis.architecture.json` deliberately, then run `npx praxiflow@2.0.0 sync` to rewrite these files and the enforcement config.
- Record why in `docs/decisions/`: copy `docs/decisions/template.md` to the next number.
