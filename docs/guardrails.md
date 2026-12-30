# Guardrails for coding agents

What a Praxis project gives a coding agent to keep its work inside the architecture, and where those guardrails stop.

**Praxis prevents nothing by force.** It installs no hooks, blocks no commands and sandboxes nothing. An agent can edit or delete any file, including the rules themselves. The guardrails are written instructions, commands that write code the expected way, and checks that catch mistakes when they are run.

## What each project gets

| Guardrail | Express, Django, Gin | Convex, Supabase | Frontend only |
| --- | --- | --- | --- |
| `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, `.mcp.json` | yes | yes | yes |
| Architecture record (`praxis.architecture.json`), folder notes, decision records | yes | yes | no |
| Feature generators, `explain`, `sync` | yes | yes | no |
| `verify` | yes | yes | yes, with the project's own scripts |
| `doctor` | yes | yes | yes |
| Layer rules that fail a build | yes | yes (Supabase: database and function rules) | no |
| `verify` in CI | yes (`--fast`) | no | no |

In a full-stack project the layer rules, record and generators cover the backend. The frontend has no layer rules.

## Instructions the agent reads

- **`AGENTS.md`**: commands, rules, generators and `@praxis:` anchors. `CLAUDE.md` points Claude Code at it.
- **`ARCHITECTURE.md`** and folder `README.md` files: what belongs where.
- **`docs/decisions/`**: why the architecture was chosen.
- **`.mcp.json`**: registers the `praxiflow` MCP server (the commands as tools) and `praxis-docs` (this documentation, read-only).
- **Design kit** (projects with a frontend): skills in `.claude/skills/`, `DESIGN.md` and `docs/agents/`. See [Design and agent kit](design-kit.md).

These are text. Nothing forces an agent to read or follow them.

## Generators

`praxiflow add resource`, `endpoint`, `function`, `internal`, `rpc`, `job` and `migration` write feature code in the layout the rules expect. Which ones exist depends on the backend ([Agent foundation](agent-foundation.md#feature-generators)). Each supports `--dry-run` and refuses to overwrite: a second run exits 4 and writes nothing. Some need the project's dependencies installed first (on Express, `add resource` needs the Prisma CLI).

A generator writes a starting point, not your business rules. On Express, Django and Gin **the routes `add resource` writes are public** until you protect them.

## Files that are not overwritten

| Command | What it leaves alone |
| --- | --- |
| Creating a project, `upgrade --out` | never writes into an existing folder |
| `adopt` | writes only files that are not there, and adds packages to the project's own list (`package.json`, `go.mod`, `pyproject.toml`); all or none |
| `add <module>` | stops before writing on a conflict or a missing anchor; in a file you edited it only adds lines, and returns what needs your judgement as steps |
| `add resource` and the other generators | refuse to overwrite a feature |
| `sync` | agent files you edited, unless `--force` |
| `upgrade` | files you edited or deleted; it lists them for you |
| `doctor --fix` | files you edited, unless `--force` |

An agent should ask the user before it passes `--force`. `add`, `sync`, `upgrade` and `doctor --fix` accept `--dry-run` or, for `doctor --fix`, a plain `doctor` run that lists the fixes first. Keep the project in Git so any change can be undone.

`praxis.fingerprints.json` records each file as Praxis wrote it, so `doctor` and `diff` can tell your edits from template changes. Editing a file is allowed and normal.

## verify

`praxiflow verify` is the one check to run after a change. It runs static checks (format, lint, type check, architecture, OpenAPI contract, `doctor`), then tests, then (without `--fast`) the running stack. In a full-stack project that includes the frontend's own lint, type check and tests, with `--fast` too. Each finding names the file, line, rule and fix; `--json` gives them as data. It exits 0 when everything passes, 1 on problems and 3 when a required tool is missing.

It needs the project's dependencies installed, the stack's toolchain, and Docker for integration tests and the runtime phase where the backend needs services. It does not touch the project's running stack, `.env` files or deployments. It only runs the checks the project has: it is not proof that the code is correct or secure.

## Architecture rules

| Backend | What fails |
| --- | --- |
| Express | a forbidden import between layers or features (dependency-cruiser), database access outside `repository.ts`, `process.env` outside config |
| Django | a broken import contract (import-linter), a query outside `repositories.py` and `models.py` |
| Gin | a broken component rule (go-arch-lint), a query outside `repository.go` |
| Convex | a function without its auth marker or validators, database access outside `handler.ts`, cross-feature imports (ESLint) |
| Supabase | a table without row level security, `verify_jwt` disagreeing with the verifier, a service-role key in frontend code (`doctor --architecture`, `verify`) |

Passing the database to another file as an argument does not get around the rule on database access: `praxiflow doctor --architecture` reads the queries themselves. On Express it also checks the import rules, so it agrees with `lint:architecture`.

`praxiflow doctor --architecture` also checks that features have a public entry and a test, the anchors exist and, on server backends, that routes and OpenAPI agree. It notes a function that looks copied from another feature, which never fails a check.

## CI

Every project gets a GitHub Actions workflow that runs on pull requests and pushes to `main`.

| Project | CI runs |
| --- | --- |
| Express, Django, Gin | lockfile, format, lint or vet, architecture check, tests against PostgreSQL, secret scan (Gitleaks), static analysis, dependency audit, image scan (Trivy), Checkov, `doctor`, `verify --fast` |
| Convex | secret scan, lint with the architecture rules, types, tests, a push to a local backend, `doctor` |
| Supabase | secret scan, Deno format, lint and tests, pgTAP, database lint, security and performance checks, current types, `doctor` |
| Frontend only | lockfile, lint, tests, build, `doctor` |

Know this:

- CI stops a merge only if you protect `main` and require the checks. Praxis does not configure your repository.
- The `doctor` and `verify` steps print a notice and pass while the Praxis version that wrote the project is not on npm.
- **Convex and Supabase CI deploys to production on a push to `main`** once the deploy secrets are set. Protect the branch before you let an agent push.
- Run the full `praxiflow verify` yourself before you ship.

## What is left to you

- Tell the agent to run `praxiflow verify`, and read what it changed.
- Require the CI checks on `main`.
- Protect routes, write access rules and test them.
- Set your own secrets. `.gitignore` keeps `.env` out of Git, but nothing stops an agent reading it on your machine.
- Set your agent's own permissions (which commands it may run, what it may reach). Praxis does not.
- Review Terraform and Kubernetes before applying them, and approve every deploy.

See also [Limits and disclaimers](limits-and-disclaimers.md) and [Use Praxis with your agent](using-with-agents.md).
