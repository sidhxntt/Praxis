# 0001. Architecture of shop

- Status: accepted
- Date: 2026-12-21
- Recorded by: Praxis 2.0.0, at generation

## Context

`shop` needed one deliberate backend architecture that people and coding agents build inside, instead of a new choice on every change, and the operational baseline production needs from the first commit.

## Decision

- Architecture: Convex (serverless architecture)
- Layers: `generated`, `shared`, `schema`, `config`, `http`, `crons`, `modules`, `tests` (see `ARCHITECTURE.md`)
- Capabilities: `scheduled-jobs`
- Node package manager: pnpm for every Node command
- Enforcement: eslint, configured in `eslint.architecture.mjs`

## Reasons

| Choice | Why |
| --- | --- |
| Server architecture | The team runs containers and wants one API process it owns. |
| Redis | Needed by background jobs. |

## Consequences

- The layer rules are enforced in CI by eslint and `praxiflow doctor --architecture`; a violation fails with the rule, the file, the line and the fix.
- New features go through the generators, so every feature has the same shape and its tests.
- Changing the architecture means editing `praxis.architecture.json`, running `praxiflow sync`, and adding a decision record here (copy `template.md` to the next number).
