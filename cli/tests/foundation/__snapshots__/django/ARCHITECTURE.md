# Architecture — shop

This project's backend is Python + Django REST Framework, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

Paths below are relative to `backend/`, the backend folder.

```text
config/                 composition root: settings/, urls.py, asgi.py, wsgi.py, celery.py
core/
├── config.py           typed config accessor, production guards
├── platform/           adapters: lifecycle, database, cache, locks, idempotency, logging, telemetry
└── http/               middleware, errors.py (exception handler), health.py
modules/<feature>/      Django app: views.py, services.py, repositories.py, serializers.py, models.py,
                        errors.py, tasks.py, api.py, migrations/, tests/
openapi/openapi.yaml    the API contract (generated from the views; checked in CI)
tests/                  health, contract and integration tests
```

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `config/**`, `manage.py` | anything |
| `config` | `core/config.py` | nothing outside itself |
| `platform` | `core/platform/**` | config |
| `http` | `core/http/**` | config, platform |
| `tooling` | `core/__init__.py`, `core/apps.py`, `core/management/**` | anything |
| `modules` | `modules/*/**` | config, platform, http, other features through their public entry (__init__.py, api.py) |
| `tests` | `tests/**` | anything |

### Layer `root`

Composition root: settings, URL configuration, ASGI/WSGI entry points and the Celery app. The only place modules are wired together.

- Paths: `config/**`, `manage.py`
- May import: anything
- Imported by: tooling, tests

Belongs here:

- Settings per environment, the root URLconf, asgi.py/wsgi.py, celery.py.

Does not belong here:

- Business logic (it belongs in a module's services.py).

### Layer `config`

Typed access to settings and the environment, with production guards. Fails fast with the key name.

- Paths: `core/config.py`
- May import: nothing outside itself
- Imported by: root, platform, http, tooling, modules, tests

Belongs here:

- The typed config accessor and its production guards.

Does not belong here:

- Reading os.environ anywhere else.
- Imports from any other layer.

### Layer `platform`

Adapters to the outside world (database helpers, cache, locks, idempotency, logging, telemetry) and the lifecycle registry. No business logic.

- Paths: `core/platform/**`
- May import: config
- Imported by: root, http, tooling, modules, tests

Belongs here:

- One adapter module per external system.
- lifecycle.py: start in order, stop in reverse.

Does not belong here:

- Business rules.
- Imports from modules or core.http.

### Layer `http`

Middleware, the DRF exception handler that writes the error envelope, and the health views. No business logic.

- Paths: `core/http/**`
- May import: config, platform
- Imported by: root, tooling, modules, tests

Belongs here:

- Middleware, errors.py (exception handler), health.py.

Does not belong here:

- Feature views (they belong in modules/<feature>/views.py).
- Imports from modules.

### Layer `tooling`

The core Django app shell: apps.py and management commands.

- Paths: `core/__init__.py`, `core/apps.py`, `core/management/**`
- May import: anything
- Imported by: root, tests

Belongs here:

- apps.py and management commands such as openapi.

Does not belong here:

- Runtime code (use config, platform or http).

### Layer `modules`

Feature slices, each a Django app: views (transport), services, repositories, serializers, models, errors, tasks, migrations and tests.

- Paths: `modules/*/**`
- May import: config, platform, http, other features through their public entry (__init__.py, api.py)
- Imported by: root, tooling, tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`, `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]`, `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- One Django app per feature: views.py → services.py → repositories.py, plus serializers.py, models.py, errors.py, tasks.py, migrations/ and tests/.
- __init__.py and api.py: the only files other modules may import.

Does not belong here:

- Queries in views: views call services, services call repositories.
- Importing another module's files other than __init__.py and api.py.
- Reading os.environ.

### Layer `tests`

Project-level tests (health, contract, integration).

- Paths: `tests/**`
- May import: anything
- Imported by: root, tooling

Belongs here:

- Health, contract and cross-module integration tests.

Does not belong here:

- Unit tests of one module (they live in the module's tests/).

## Dependency rules

1. Each feature lives in `modules/<feature>/` and has its own `__init__.py`.
2. Another feature is imported only through `__init__.py` and `api.py`; never its `repositories.py`, `serializers.py`, `models.py` or `errors.py`.
3. Call order inside a feature: `views.py` → `services.py` → `repositories.py`. A file imports only the next stage, never an earlier one and never one further down.
4. Every feature has a test (`tests/**/test_*.py`, `test_*.py` and `tests.py`).
5. Only `config/**`, `core/config.py` and `manage.py` read the environment; everything else receives config.
6. `config`, `platform` and `http` never import from `modules`.
7. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).

## Stack conventions

- The foundation packages live inside core/ (core.platform, core.http) so they never shadow Python's own http and platform modules.
- Every schema change is a migration in the owning module, committed with the model change.
- Views are transport only; permission and domain policy live in services, data access in repositories.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| migrations | `modules/*/migrations` |

## Anchors

| File | Anchors |
| --- | --- |
| `config/settings/base.py` | `@praxis:imports`, `@praxis:installed-apps`, `@praxis:middleware-before`, `@praxis:middleware`, `@praxis:settings` |
| `config/asgi.py` | `@praxis:imports`, `@praxis:platform`, `@praxis:startup`, `@praxis:shutdown` |
| `config/urls.py` | `@praxis:imports`, `@praxis:routes` |
| `pyproject.toml` | `@praxis:dependencies`, `@praxis:dev-dependencies` |

## Capabilities

- `redis-cache`
- `background-jobs`

## Enforcement

- import-linter 2.18 checks the layer rules; config: `backend/pyproject.toml`, written from `praxis.architecture.json`. Run `cd backend && pdm run lint-imports`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
