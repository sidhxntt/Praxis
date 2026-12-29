# Adopt a backend that lives in a folder

Status: Proposed 2026-12-29; built on `feat/adopt-in-folder` for review. Extends [Adopt an existing project](2026-12-29-adopt-existing-project.md). Written against `eb1877df`. Paths are under `cli/src/` unless they say otherwise.

## Goal

A product repository keeps its Express backend in `server/`, beside `web/` and a mobile app. `praxiflow adopt --project server` adopts that folder where it is. Every other folder stays as it was, and people go on committing to it meanwhile. Today `adopt` refuses this and advises splitting the repository (`adopt/detect.ts:88-90`, `:379-394`).

## What assumes the repository's root

Most commands do not. They start from the nearest folder with a `praxis.config.json` (`lifecycle/project.ts:40-49`, `verify/project.ts:78-86`) and take every path from there.

| Part | What it does today | In a folder |
| --- | --- | --- |
| `doctor`, `diff`, `status`, `sync`, `upgrade`, `add`, `view`, `explain`, the generators, fingerprints | the nearest configuration: `lifecycle/doctor.ts:303`, `diff.ts:69`, `status.ts:99`, `sync.ts:350`, `upgrade.ts:158`, `add.ts:140`, `view/data.ts:135`, `explain.ts:40`, `generators/project.ts:40` | work |
| `verify` | Compose file, `.env.example` and `node_modules` from the project folder (`verify/compose.ts:65-74`, `:171`, `steps/static.ts:36`); containers named after the project's name, not its folder (`compose.ts:77-79`) | works; Compose reads the folder's own `.env` |
| All of them, run at the repository's root | "not a Praxis project" (`lifecycle/project.ts:57-62`) | right, but should name the folder |
| MCP server | `project` is relative to where it was started (`mcp/server.ts:251`) | works; the agent must pass `project` |
| `adopt`: Git | `status --porcelain` covers the whole repository (`adopt/detect.ts:93`); `show <commit>:package.json` and the names `diff --name-status` prints are relative to the repository's root (`adopt/stages.ts:221`, `:234`) | must be limited to the folder |
| `adopt`: the copy | `ls-files` lists the current folder only (`adopt/sandbox.ts:203`) | already copies only the folder |
| `.github/workflows/ci.yml`, `.github/dependabot.yml`, `.gitleaks.toml` | written in the project folder | GitHub and Gitleaks read them at the repository's root only, so they would do nothing |
| `AGENTS.md` | "Run these from the repository root" (`foundation/render.ts:218`) | wrong |
| `render.yaml`, `.railway/` from `add deployment.*` | written in the project folder | the host must be told the folder |

## The model: the project is the folder

`praxis.config.json` and everything Praxis writes go in `server/`, exactly as in a repository of its own.

The other way is the generated full-stack layout: configuration at the root, `backend/` and `frontend/` below it. It would rename the backend's folder, put a root `package.json` with workspaces above a client Praxis did not write, and make `doctor` and `verify` responsible for that client. It also cannot describe two backends or a mobile app. Rejected.

One addition: `"folder": "server"` in `praxis.architecture.json`, beside `apiPrefix` and `runtime`, which also describe what Praxis did not lay out. `AGENTS.md` then names the folder its commands run in, and `sync` keeps it. It is recorded, not looked up, so a copy without Git (the sandbox, a Docker build) gives the same files. A generated project has no such field and stays byte-identical.

## Git

- **Uncommitted changes:** inside the folder they block, as today. Outside it they do not; `--check` notes them and says to commit only the folder.
- **Branch:** the rule is unchanged, because a branch belongs to the whole repository.
- **Other people's commits:** merging the main branch at any stage is fine. The start commit stays an ancestor, and every comparison with it covers the folder only. Migrations others add are allowed and may not change after that, as today.
- **Undo:** unchanged. Delete the branch, or revert the pull request.

## Outside the folder

**Praxis changes no file outside the folder.** Files there belong to other people and are often there already. (While it puts files in place it keeps them for a moment in a hidden folder beside the project, as it does everywhere: `lifecycle/add.ts:605-611`.) The steps ask the agent to change these four, and no others:

| File at the repository's root | Change |
| --- | --- |
| `.github/workflows/<folder>.yml` | Praxis's CI for this folder: triggered by its paths, with its working directory. `adopt` puts it, ready to copy, in the reference folder. With a workflow of its own, the project adds one `verify` step instead |
| `.github/dependabot.yml` | entries for the folder |
| `AGENTS.md` and `CLAUDE.md` | one paragraph: `server/` is a Praxis project, read `server/AGENTS.md` before changing it |
| `.mcp.json` | the two servers, for people who open the repository's root; the tools then need `project: "server"` |

Files that build, start or deploy the backend from outside (a root Compose file, a workflow, a `Makefile`) are listed by `--check` and named again when the code moves, because they may name an old path.

`exclude` starts with `.github/` and `.gitleaks.toml`, so `doctor` and `upgrade` do not ask for files nothing would read. `add` already shows what a module would change in an excluded workflow.

**What agents see.** The folder's `AGENTS.md`, `CLAUDE.md`, `.mcp.json` and editor settings are complete for an agent opened in the folder. An agent opened at the root reads the root's files, so the paragraph above sends it on. Existing root files are joined, never replaced.

## Refused, with what to do

- **`workspace`: the folder is a member of a JavaScript workspace.** The lockfile and `node_modules` are then at the root (tried with npm, pnpm, Yarn and Bun). The Docker build, the frozen install and `verify` need them in the folder. Take the folder out of the root's `workspaces` (or `pnpm-workspace.yaml`), install in it, and commit its lockfile. A workspace that does not list the folder is no obstacle.
- **`outside-code`: the folder's code reaches outside it.** An import of `../shared`, a `tsconfig.json` that extends one above, a `file:` dependency. The folder must build alone, in its image and in the copy the checks run in. Each file is named with its line.
- **`already-praxis`: a folder above is a Praxis project**, such as `backend/` of a generated full-stack project.
- **Run at the repository's root:** `adopt` names the folders with an Express application and gives the command for each.

## Two backends in one repository

Each is a project of its own, adopted by itself, with its own `praxis.adoption.json`, records and version of Praxis. Two adoptions can run at the same time on two branches. Their project names must differ, because `verify` names its containers after them; `--check` says when another project in the repository has the same one, and `--config` sets another.

## Decided here

No choice needs the owner. Two are worth knowing: Praxis leaves the four root files to the agent, and workspaces are refused rather than supported. Supporting them means a second meaning of "the lockfile" in `verify`, the image, CI and `add`; it can come later without changing this model.

## Build order

1. The record's `folder` and the agent files; the message that names a project below the current folder.
2. `adopt` in a folder: Git, blockers, `--check`.
3. The stages, the reference's workflow and Dependabot entries, and the steps for the root.
4. A fixture with `server/`, `web/` and `mobile/`, commits from others while it runs, and a real adoption followed by every command, from the folder and with `--project`.
5. Documentation.
