# backend/modules/ — modules layer

Feature slices, each a Django app: views (transport), services, repositories, serializers, models, errors, tasks, migrations and tests, with a public entry (__init__.py and api.py).

Belongs here:

- One Django app per feature: views.py → services.py → repositories.py, plus serializers.py, models.py, errors.py, tasks.py, urls.py, migrations/ and tests/.
- __init__.py and api.py: the only files other modules may import.

Does not belong here:

- Queries in views: views call services, services call repositories.
- Importing another module's files other than __init__.py and api.py.
- Reading os.environ.

Imports and generators:

- May import: config, platform, http, other features through their public entry (__init__.py, api.py)
- Imported by: root, tooling, tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`, `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-modules`.
