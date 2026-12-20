---
name: praxiflow
description: Creates a new project with Praxis (praxiflow) - a Next.js, Vite, Vue, Astro or Angular frontend, an Express API, or a production Django or Go backend - from a plain description. Use when the user wants to start, scaffold or generate a new app, site, API or backend, including when they describe what they want without naming technologies.
---

# Create a project with Praxis

Praxis writes a new project from a validated configuration. You do not
choose files or write boilerplate; you choose a configuration, confirm it
with the user, and let Praxis generate it. The same configuration always
produces the same project.

## Tools

The plugin's MCP server (`praxiflow`) gives you five tools:

| Tool | Use it to |
| --- | --- |
| `propose_config` | Turn the user's own words into a configuration with a one-line reason for every choice |
| `list_options` | See every question, its values and what each means, the defaults and the rules |
| `validate_config` | Check a configuration; an invalid one comes back with the valid values |
| `dry_run` | See the destination, modules and every file that would be written; writes nothing |
| `create_project` | Write the project. Never writes into an existing folder |

Every tool that takes a configuration accepts `config` (the
praxis.config.json shape), `answers` (one value per builder question, such
as `{"type": "frontend", "framework": "vue"}`), or both; answers win. Any
question left out takes its default. Pass `name` for the project name and
`directory` for the folder it is created in (defaults to the current
working directory).

If the MCP server is not available, run the CLI with the same options and
read its JSON output instead:

```bash
npx praxiflow propose "a booking site for my yoga studio" --json
npx praxiflow options --json
npx praxiflow yoga-studio --type fullstack --auth self-hosted --dry-run --json
npx praxiflow yoga-studio --type fullstack --auth self-hosted --no-install --json
```

Never start the interactive builder (`npx praxiflow` with no flags): it
needs a person at a terminal.

## Steps

1. **Ask what they are building, in their words.** Who uses it, whether
   people sign in, whether it stores data, where it should run. Do not ask
   them to pick technologies unless they want to.
2. **Propose.** Call `propose_config` with their description. Show the
   `summary`, then each explanation in plain language, and any `notes`
   (things Praxis does not generate, such as payments). Ask whether to go
   ahead or change something.
3. **Adjust.** Turn each requested change into an answer (call
   `list_options` if you need the exact value) and call `validate_config`
   with the proposed `config` plus your `answers`. If it is invalid, the
   result names the field and lists the valid values; fix it and retry
   rather than guessing.
4. **Preview.** Call `dry_run` and tell the user where the project will be
   written and what it contains (modules and a short description of the
   files, not the whole list unless asked).
5. **Create.** Call `create_project` with the same arguments. Installing
   dependencies is off by default because it can take minutes; pass
   `install: true` only if the user wants it now.
6. **Hand over.** Show the returned `nextSteps` and explain each in one
   sentence (for example, "copy .env.example to .env, then set
   JWT_SECRET"). Point to the generated README.md.

## Rules

- Never write or edit praxis.config.json by hand to create a project; build
  the configuration through `propose_config`, `answers` and
  `validate_config`.
- Never pass `outDir` or a `directory` that already contains the project
  name; Praxis refuses to overwrite, and the error says so.
- Use lowercase letters, digits and hyphens for names. If a name is
  rejected, use the suggested slug in the error.
- Terraform needs a cloud (`aws`, `azure` or `gcp`). Ask the user rather
  than assuming when it matters to them.
- For a team: put the shared stack in a preset file and give each service a
  config with `"extends": "<path to preset>"` and its own `"name"`. Pass it
  as `config` (relative paths resolve against `directory`).
- Errors from every tool have a stable `error.code`: `invalid_value`,
  `invalid_config`, `usage`, `destination_exists`, `missing_tools`,
  `setup_failed` or `error`. Read `error.validValues` when present.
