# Architecture — shop

This project's backend is Python + Django REST Framework, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

Paths below are relative to `backend/`, the backend folder.

```text
config/                 composition root: settings/, urls.py, asgi.py, wsgi.py, runtime.py, gunicorn.py
core/
├── config.py           typed config: load_config(), production guards
├── platform/           adapters: lifecycle, database, locks, idempotency, logging, …
├── http/               middleware, errors.py (error envelope), pagination.py, health.py
├── migrations/         idempotency_keys
└── management/         management commands (openapi)
modules/<feature>/      Django app: __init__.py, api.py, views.py, services.py, repositories.py,
                        serializers.py, models.py, errors.py, urls.py, tasks.py, migrations/, tests/
openapi/openapi.yaml    the API contract (generated from the views; checked by pdm run schema-check)
tests/                  health, contract, http and integration tests
```

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `config/**`, `manage.py` | anything |
| `config` | `core/config.py` | nothing outside itself |
| `platform` | `core/platform/**` | config |
| `http` | `core/http/**` | config, platform |
| `tooling` | `core/__init__.py`, `core/apps.py`, `core/migrations/**`, `core/management/**`, `modules/__init__.py` | anything |
| `modules` | `modules/*/**` | config, platform, http, other features through their public entry (__init__.py, api.py) |
| `tests` | `tests/**` | anything |

### Layer `root`

Composition root: settings, the root URLconf, the ASGI/WSGI entry points, the platform wiring (config/runtime.py), Gunicorn's and Celery's configuration. The only place modules are wired together.

- Paths: `config/**`, `manage.py`
- May import: anything
- Imported by: tooling, tests

Belongs here:

- Settings per environment, urls.py (mounts every module's urls.py), asgi.py/wsgi.py, runtime.py (which adapters start, in order), gunicorn.py, celery.py.

Does not belong here:

- Business logic (it belongs in a module's services.py).

### Layer `config`

The typed configuration: reads and validates the environment once (load_config), with production guards. Fails fast with the key name.

- Paths: `core/config.py`
- May import: nothing outside itself
- Imported by: root, platform, http, tooling, modules, tests

Belongs here:

- AppConfig, load_config() and the production guards (secret length, CORS, debug, placeholders).

Does not belong here:

- Reading os.environ anywhere else: settings pass typed values in.
- Imports from any other layer.

### Layer `platform`

Adapters to the outside world (database, locks, idempotency, logging, cache, queue, mailer, storage, telemetry) and the lifecycle registry. Each adapter has start() and stop(). No business logic.

- Paths: `core/platform/**`
- May import: config
- Imported by: root, http, tooling, modules, tests

Belongs here:

- One adapter module per external system, with start() and stop().
- lifecycle.py: start in order, stop in reverse, memoised, with a time limit.

Does not belong here:

- Business rules or feature types.
- Imports from modules or core.http.

### Layer `http`

Middleware (request ID, access log, security headers, rate limits, body limit, Idempotency-Key), the error envelope (errors.py), cursor pagination and the health probes. No business logic.

- Paths: `core/http/**`
- May import: config, platform
- Imported by: root, tooling, modules, tests

Belongs here:

- middleware.py, errors.py (AppError and the DRF exception handler), pagination.py, health.py.

Does not belong here:

- Feature views (they belong in modules/<feature>/views.py).
- Imports from modules.

### Layer `tooling`

The core Django app shell: apps.py, its migrations (idempotency_keys) and management commands.

- Paths: `core/__init__.py`, `core/apps.py`, `core/migrations/**`, `core/management/**`, `modules/__init__.py`
- May import: anything
- Imported by: root, tests

Belongs here:

- apps.py, core/migrations, and management commands such as openapi.

Does not belong here:

- Runtime code (use config, platform or http).

### Layer `modules`

Feature slices, each a Django app: views (transport), services, repositories, serializers, models, errors, tasks, migrations and tests, with a public entry (__init__.py and api.py).

- Paths: `modules/*/**`
- May import: config, platform, http, other features through their public entry (__init__.py, api.py)
- Imported by: root, tooling, tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`, `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]`

Belongs here:

- One Django app per feature: views.py → services.py → repositories.py, plus serializers.py, models.py, errors.py, tasks.py, urls.py, migrations/ and tests/.
- __init__.py and api.py: the only files other modules may import.

Does not belong here:

- Queries in views: views call services, services call repositories.
- Importing another module's files other than __init__.py and api.py.
- Reading os.environ.

### Layer `tests`

Project-level tests (health, contract, the http layer, integration against PostgreSQL).

- Paths: `tests/**`
- May import: anything
- Imported by: root, tooling

Belongs here:

- Health, contract, http and cross-module integration tests.

Does not belong here:

- Unit tests of one module (they live in the module's tests/).

## Dependency rules

1. Each feature lives in `modules/<feature>/` and has its own `__init__.py`.
2. Another feature is imported only through `__init__.py` and `api.py`; never its `repositories.py`, `serializers.py`, `models.py` or `errors.py`.
3. Call order inside a feature: `views.py` → `services.py` → `repositories.py`. A file imports only the next stage, never an earlier one and never one further down.
4. Data access (`models.py`) happens only in `repositories.py` and `models.py`.
5. Every feature has a test (`tests/**/test_*.py`, `test_*.py` and `tests.py`).
6. Only `config/**`, `core/config.py` and `manage.py` read the environment; everything else receives config.
7. `config`, `platform` and `http` never import from `modules`.
8. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).

## Stack conventions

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

## Anchors

| File | Anchors |
| --- | --- |
| `config/settings/base.py` | `@praxis:imports`, `@praxis:installed-apps`, `@praxis:middleware-before`, `@praxis:middleware`, `@praxis:settings` |
| `config/runtime.py` | `@praxis:imports`, `@praxis:platform` |
| `config/asgi.py` | `@praxis:imports`, `@praxis:config`, `@praxis:startup`, `@praxis:shutdown` |
| `config/wsgi.py` | `@praxis:imports`, `@praxis:config` |
| `config/urls.py` | `@praxis:imports`, `@praxis:routes` |
| `pyproject.toml` | `@praxis:dependencies`, `@praxis:dev-dependencies`, `@praxis:mypy-overrides` |
| `config/celery.py` | `@praxis:imports`, `@praxis:platform` |

## Capabilities

- `redis-cache`
- `background-jobs`

## Enforcement

- import-linter 2.18 checks the layer rules; config: `backend/pyproject.toml`, written from `praxis.architecture.json`. Run `cd backend && pdm run architecture`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
