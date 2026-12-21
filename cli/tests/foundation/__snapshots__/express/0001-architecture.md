# 0001. Architecture of shop

- Status: accepted
- Date: 2026-12-21
- Recorded by: Praxis 2.0.0, at generation

## Context

`shop` needed one deliberate backend architecture that people and coding agents build inside, instead of a new choice on every change, and the operational baseline production needs from the first commit.

## Decision

- Architecture: TypeScript + Express (server architecture)
- Layers: `root`, `config`, `platform`, `http`, `modules`, `jobs`, `db`, `tests` (see `ARCHITECTURE.md`)
- Capabilities: `redis-cache`, `background-jobs`, `sentry`
- Node package manager: npm for every Node command
- Enforcement: dependency-cruiser, configured in `.dependency-cruiser.cjs`

## Reasons

| Choice | Why |
| --- | --- |
| Server architecture | The team runs containers and wants one API process it owns. |
| Redis | Needed by background jobs. |

## Consequences

- The layer rules are enforced in CI by dependency-cruiser and `praxiflow doctor --architecture`; a violation fails with the rule, the file, the line and the fix.
- New features go through the generators, so every feature has the same shape and its tests.
- Changing the architecture means editing `praxis.architecture.json`, running `praxiflow sync`, and adding a decision record here (copy `template.md` to the next number).
