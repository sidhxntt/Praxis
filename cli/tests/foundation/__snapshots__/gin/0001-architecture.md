# 0001. Architecture of shop

- Status: accepted
- Date: 2026-12-21
- Recorded by: Praxis 2.0.0, at generation

## Context

`shop` needed one deliberate backend architecture that people and coding agents build inside, instead of a new choice on every change, and the operational baseline production needs from the first commit.

## Decision

- Architecture: Go + Gin (server architecture)
- Layers: `root`, `config`, `platform`, `http`, `modules`, `jobs`, `generated`, `db` (see `ARCHITECTURE.md`)
- Capabilities: none
- Backend dependencies: Go modules (go.mod, go.sum)
- Enforcement: go-arch-lint, configured in `.go-arch-lint.yml`

## Reasons

| Choice | Why |
| --- | --- |
| Server architecture | The team runs containers and wants one API process it owns. |
| Redis | Needed by background jobs. |

## Consequences

- The layer rules are enforced in CI by go-arch-lint and `praxiflow doctor --architecture`; a violation fails with the rule, the file, the line and the fix.
- New features go through the generators, so every feature has the same shape and its tests.
- Changing the architecture means editing `praxis.architecture.json`, running `praxiflow sync`, and adding a decision record here (copy `template.md` to the next number).
