# Arms

Each arm is a starting point for the same task (spec 12.1). One module per arm,
all with the same shape: `setup()` prepares the repository and returns how the
graded application is started.

| Arm | Module | Shape | Starting point |
|---|---|---|---|
| A | [`a-bare.mjs`](a-bare.mjs) | `bare` | an empty git repository |
| B | [`b-starter.mjs`](b-starter.mjs) | `bare` | the pinned generic Express + TypeScript starter (`edwinhern/express-typescript` at `983fa041`, the one the phase 1 probes used, verified by its tarball SHA-256) |
| C | [`c-praxis.mjs`](c-praxis.mjs) | `praxis` (2.0) or `praxis-1x` (1.4.6) | a Praxis Express project, with its agent files, its MCP tools and `praxiflow verify` |
| D | [`d-praxis-no-context.mjs`](d-praxis-no-context.mjs) | same as C | arm C with `AGENTS.md`, `CLAUDE.md`, the MCP server and the `verify` script removed |

## Which Praxis version

Arm C and D take `--praxis-version`:

- `2.0` (default) builds with the repository's own CLI (`cli/dist/index.js`,
  after `npm run build:cli`), or with `--praxis-cli <path>`;
- `1.4.6` installs the frozen package from npm (`npx praxiflow@1.4.6`), with the
  1.x answers the phase 1 probes recorded, including `--deploy docker` so the
  project has a Dockerfile.

The two versions generate different layouts, so their shapes differ. Tasks that
start from a baseline (`baseline: orders`) only have overlays for `bare` and
`praxis`, so a day-two task on a 1.4.6 project is refused with that reason. The
1.4.6-against-2.0 comparison in the pilot therefore rests on the greenfield
tasks, which start from nothing on every arm. A `praxis-1x` baseline would
extend it to the day-two set; it is not written yet.

## What a setup returns

```js
{
  shape: "praxis",
  repo: "<the repository the agent works in>",
  launch: { /* how the grader starts the result; see ../grader/src/task/launch.mjs */ },
  adapter: { /* what the ten production-readiness probes need; see ../grader/src/adapter.mjs */ },
  agent: { mcp: true, instructionFiles: ["AGENTS.md", "CLAUDE.md"] },
  provenance: { /* versions, commands, digests: what the run can be reproduced from */ }
}
```

Nothing here runs an agent, and nothing here grades: the runner calls `setup()`,
then the agent (or, in `--dry-run`, the reference solution), then the grader.
