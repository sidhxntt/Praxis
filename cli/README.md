# Praxis Flow

Praxis Flow is a composable CLI for generating native frontend, backend, full-stack, and production-backend projects. It includes five frontend frameworks, JavaScript and TypeScript support, a library of animated landing-page heroes for Next.js and Vite (React), Express projects, and Praxis Pro backends for Django/DRF or Go/Gin.

## Install from npm

Praxis Flow is public on npm and requires no registry configuration or authentication:

```bash
npm install --global praxiflow
praxiflow
```

Or run it without a permanent global installation:

```bash
npx praxiflow
```

## Usage

```bash
praxiflow                                   # interactive builder (needs a terminal)
praxiflow my-app --quick                    # recommended defaults
praxiflow --config praxis.config.json       # from a saved configuration
praxiflow --config praxis.config.json --out ../my-app-2   # regenerate into a new folder
praxiflow --version
praxiflow help
```

Options: `--quick`, `--config <file>` (or `--config=<file>`), `--out <dir>`, `--no-install`, `--no-git`, `-v/--version`, `-h/--help`. Without a terminal (CI, agents, pipes) use `--quick` with a project name or `--config`; both print plain text.

Before composing, Praxis checks that the tools it will run (`git`, the package manager, `pdm` or `go`) are installed. If an install step fails afterwards, the project is kept and the error prints the commands to finish. Inside an existing Git repository, `git init` is skipped.

`praxis.config.json` records the project, not the run: it carries `schemaVersion` 3, the `praxisVersion` that wrote it and the resolved `modules`, and leaves out `--no-install` and `--no-git`.

Every generated project includes `AGENTS.md` (commands for the chosen package manager, the rules its CI enforces, the `@praxis:` anchors and the extension rules for its stack), `ARCHITECTURE.md`, and a one-line `CLAUDE.md` that points Claude Code at `AGENTS.md`. The README links them and shows how to regenerate with the same Praxis version.

Generated backend projects include `.env.example`; copy it to `.env` and configure every required value before starting the backend. Every generated project includes a README, a `.gitignore` that keeps `.env`, dependencies and build output out of Git, and a `.gitattributes` that keeps line endings LF; every generated frontend includes its selected `DESIGN.md`.

Full documentation is available in the [Praxis repository](https://github.com/sidhxntt/Praxis) and [GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki).
