# Praxis — agent instructions

Praxis (`praxiflow` on npm) is the architecture foundation for agentic development: a CLI that generates production-ready projects and keeps their architecture enforced.

## Source of truth for current work

The 2.0 redesign is specified in:

- `docs/superpowers/specs/2026-12-21-praxis-2-architecture-foundation.md` — the whole redesign: locked decisions (section 2), final decisions (section 17), phases and acceptance criteria (section 15). Read it before changing anything.
- `docs/superpowers/specs/2026-12-21-serverless-reference-patterns.md` — the Supabase and Convex contract (phase 4).

Before any template change, follow the bootstrap sequence in `docs/template-agent-guide.md`: resolve the context bundle, read the manifests and overlays, then the tests. Read `docs/edge-case-status.md` and `cli/CHANGELOG.md` so fixed defects are not reintroduced.

## Rules

- 2.0 is merged into `main`, which is protected: every change goes through a pull request and must pass the required checks. Build each change on its own branch, keep it small, and include its tests.
- Never publish to npm, create tags, push releases or handle secrets.
- `cli/templates/foundation.design` (the design and agent kit every frontend project gets, `docs/design-kit.md`) is Praxis's own writing plus two MIT skills. Never add third-party text, code or images to it without a licence that allows republishing. Mark anything temporary `praxis-placeholder`; `npm run release:check-placeholders` then blocks a release.
- Keep exact version pins, lockfile-only installs, SHA-pinned actions, fingerprints, determinism and `doctor` exactness.
- GitHub Actions run on every pull request. Still verify locally with the commands below and report the output before opening one.
- User-visible changes go in `cli/CHANGELOG.md` under an "Unreleased" heading; architecture changes update `docs/`.

## Verification commands

```bash
npm ci
npm run build:cli
npm --workspace cli test
npm run docs:check
npm run web:options:check
npm run build:web
node cli/scripts/runtime/verify.mjs --list   # runtime harness; needs Docker
node cli/scripts/runtime/determinism.mjs     # same config twice → identical bytes
```
