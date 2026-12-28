import path from "node:path";
import { AGENT_CONFIG_DIRECTORIES, MCP_CONFIG_FILE, mentionsAgentConfigs, mentionsMcpConfig } from "./agentSetup";
import {
  backendDirectory,
  expressServer,
  firstExisting,
  frontendDirectory,
  RenderContext,
  stackLines,
} from "./context";
import { moduleSummary, PATH_PURPOSES, pageForModule, wikiUrl } from "./knowledge";
import { bullets, code, document, fence, list, table } from "./markdown";
import { summarizePaths } from "./modules";
import { joinPath, readComposeServices, readEnvKeys } from "./project";

export function renderArchitecture(context: RenderContext): string {
  const { config } = context;
  return document([
    `# How ${config.name} is put together`,
    `This is the map of the project as Praxis ${context.praxisVersion} generated it, from the choices in ${code("praxis.config.json")}. ${code("AGENTS.md")} has the commands and the rules for changing it. Praxis does not update this file: when you change the structure, update the map in the same change.`,
    "## Stack",
    bullets(stackLines(context)),
    "## Directory map",
    directoryMap(context),
    "## Request flow",
    requestFlow(context),
    "## Startup and shutdown",
    startupAndShutdown(context),
    "## Configuration and environment",
    configuration(context),
    infrastructure(context),
    "## Composed modules",
    composedModules(context),
    "## Further reading",
    furtherReading(context),
  ]);
}

function directoryMap(context: RenderContext): string {
  const { project, config } = context;
  const packageDirectories = config.projectType === "fullstack" ? ["frontend", "backend"] : [];
  const entries = new Set<string>(["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md"]);
  for (const entry of [...project.files, ...project.directories]) {
    if (!entry.includes("/")) entries.add(entry);
  }
  for (const directory of packageDirectories) {
    for (const entry of [...project.files, ...project.directories]) {
      if (path.posix.dirname(entry) === directory) entries.add(entry);
    }
  }
  // Deeper entries that carry meaning (entry points, settings, migrations).
  for (const key of Object.keys(PATH_PURPOSES).filter((item) => item.includes("/"))) {
    for (const directory of ["", ...packageDirectories]) {
      const candidate = joinPath(directory, key);
      if (project.exists(candidate)) entries.add(candidate);
    }
  }
  const rows = [...entries]
    .filter((entry) => entry !== ".github" || project.directories.has(".github"))
    // The map of an older project must not change under a newer CLI: add would call it edited.
    .filter((entry) => entry !== MCP_CONFIG_FILE || mentionsMcpConfig(context.praxisVersion))
    .filter((entry) => !AGENT_CONFIG_DIRECTORIES.includes(entry) || mentionsAgentConfigs(context.praxisVersion))
    .sort((a, b) => a.localeCompare(b))
    .map((entry) => {
      const isDirectory = project.directories.has(entry);
      const local = packageDirectories.find((directory) => entry.startsWith(`${directory}/`));
      const key = local ? entry.slice(local.length + 1) : entry;
      const purpose = PATH_PURPOSES[key] ?? PATH_PURPOSES[path.posix.basename(entry)] ?? "";
      return [code(isDirectory ? `${entry}/` : entry), purpose];
    });
  return table(["Path", "What it is"], rows);
}

function requestFlow(context: RenderContext): string {
  const { config, project } = context;
  const sections: string[] = [];
  const frontend = frontendDirectory(config);
  if (frontend !== undefined && config.projectType !== "pro-backend") {
    const entries = firstExisting(project, frontend, [
      "app/page.tsx", "app/page.jsx", "src/main.tsx", "src/main.jsx", "src/main.ts", "src/main.js",
      "src/pages/index.astro",
    ]);
    const client = firstExisting(project, frontend, [
      "lib/api.ts", "lib/api.js", "src/lib/api.ts", "src/lib/api.js", "src/app/api.ts",
    ]);
    const envKeys = readEnvKeys(project.text(joinPath(frontend, ".env.example")));
    const apiKey = envKeys.find((key) => /API_URL$/.test(key));
    const lines = [
      `The browser loads the frontend${entries ? `, which starts at ${code(entries)}` : ""}.`,
    ];
    if (client) {
      lines.push(
        `Calls to the API go through ${code(client)}${apiKey ? `, which reads the API address from ${code(apiKey)}` : ""}. The frontend never imports backend source; the contract is HTTP.`,
      );
    } else if (config.projectType === "frontend") {
      lines.push("This project has no backend; data comes from whatever APIs you add.");
    }
    sections.push(lines.join(" "));
  }

  const server = expressServer(context);
  if (server) {
    const registrations = (project.text(server) ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^app\.(use|get|post|put|patch|delete|all)\(/.test(line));
    sections.push(
      `${config.projectType === "fullstack" ? "On the backend, a" : "A"} request passes through ${code(server)} in registration order. ${code("/health")} is registered first, so authentication and service middleware can never fail a health check; the final handler turns unhandled errors into a JSON 500.`,
      fence("ts", registrations),
    );
  }

  if (config.projectType === "pro-backend" && config.pro.stack === "python-django") {
    const settings = project.text("config/settings/base.py") ?? "";
    const middleware = /MIDDLEWARE = \[([\s\S]*?)\n\]/.exec(settings)?.[1]
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("\""))
      .map((line) => line.replace(/[",]/g, "")) ?? [];
    const urls = (project.text("config/urls.py") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("path("));
    sections.push(
      `Gunicorn runs the ASGI application from ${code("config/asgi.py")} with Uvicorn workers. Each request passes through the middleware in ${code("config/settings/base.py")}, in this order:`,
      fence("text", middleware),
      `Then ${code("config/urls.py")} routes it:`,
      fence("python", urls),
      project.files.has("core/urls.py")
        ? `${code("core/urls.py")} holds the health views under api/v1/health/. Views stay transport-oriented: DRF authentication and permissions decide access, and domain work goes through the ORM inside Django's transaction handling.`
        : "",
    );
  }

  if (config.projectType === "pro-backend" && config.pro.stack === "go-gin") {
    const router = "internal/httpserver/router.go";
    const registrations = (project.text(router) ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^\w+\.(Use|GET|POST|PUT|PATCH|DELETE|Group|NoRoute)\(/.test(line)
        || /^\w+ := \w+\.Group\(/.test(line));
    sections.push(
      `${code("cmd/api/main.go")} builds the router with ${code(router)}. Requests pass through these registrations in order; middleware registered with Use runs before every handler:`,
      fence("go", registrations),
      "Handlers map transport data, services apply policy, and persistence sits behind typed interfaces implemented with sqlc queries.",
    );
  }
  return sections.filter(Boolean).join("\n\n");
}

function startupAndShutdown(context: RenderContext): string {
  const { config, project } = context;
  const sections: string[] = [];
  const server = expressServer(context);
  if (server) {
    const lines = (project.text(server) ?? "").split("\n");
    const start = lines.findIndex((line) => line.includes("@praxis:startup"));
    const listen = lines.findIndex((line, index) => index > start && /await new Promise|app\.listen\(/.test(line));
    const steps = start >= 0 && listen > start
      ? lines.slice(start + 1, listen).map((line) => line.trim()).filter(Boolean)
      : [];
    const env = firstExisting(project, path.posix.dirname(path.posix.dirname(server)), ["src/lib/env.ts", "src/lib/env.js"]);
    const shutdown = firstExisting(project, path.posix.dirname(path.posix.dirname(server)), ["src/lib/shutdown.ts", "src/lib/shutdown.js"]);
    sections.push(
      bullets([
        `${code(server)} first imports dotenv/config, so ${code(".env")} is loaded before anything reads the environment${env ? `; ${code(env)} parses the port and the CORS origins` : ""}.`,
        steps.length
          ? "start() then runs these module startup steps, in order, before the server listens:"
          : "start() has no module startup steps; it listens straight away.",
      ]),
      steps.length ? fence("ts", steps) : "",
      bullets([
        "Only after every step succeeds does the server listen and install SIGINT and SIGTERM handlers.",
        `Shutdown${shutdown ? ` (${code(shutdown)})` : ""} runs once, however often it is triggered: it stops the HTTP server first, then runs every registered shutdown task together. A task is registered only after its resource opened, so a failed startup runs the same shutdown and closes exactly what was opened, then exits with code 1.`,
        "With START_SERVER=false (the smoke test) the module exports the app without starting, connecting or listening.",
      ]),
    );
  }

  if (config.projectType === "pro-backend" && config.pro.stack === "python-django") {
    const asgi = (project.text("config/asgi.py") ?? "")
      .split("\n")
      .filter((line) => line.trim() && !/^(import|from) /.test(line) && !line.trim().startsWith("#"));
    const compose = project.text("docker-compose.yml") ?? "";
    const apiCommand = /\n {2}api:[\s\S]*?\n {4}command: (\[.*\])/.exec(compose)?.[1];
    const graceful = /--graceful-timeout", "(\d+)"/.exec(project.text("Dockerfile") ?? "")?.[1];
    const services = readComposeServices(compose);
    sections.push(
      `${code("config/asgi.py")} runs once per worker process before the first request:`,
      fence("python", asgi),
      bullets([
        apiCommand
          ? `In Compose the api container applies migrations, then starts Gunicorn: ${code(apiCommand)}. Outside Compose, migrations are an explicit step (see AGENTS.md).`
          : "Migrations are an explicit step before the server starts (see AGENTS.md).",
        `The readiness view${project.files.has("core/views.py") ? ` in ${code("core/views.py")}` : ""} checks the database${/caches\[/.test(project.text("core/views.py") ?? "") ? ` and the default cache${services.includes("redis") ? " (Redis)" : ""}` : ""}; liveness only proves the process is up.`,
        `On SIGTERM Gunicorn stops accepting connections and lets in-flight requests finish${graceful ? ` for up to ${graceful} seconds` : ""}.`,
        ...(services.includes("worker")
          ? ["The Celery worker is a separate process with its own shutdown: it finishes the tasks it holds before exiting."]
          : []),
      ]),
    );
  }

  if (config.projectType === "pro-backend" && config.pro.stack === "go-gin") {
    const main = (project.text("cmd/api/main.go") ?? "").split("\n");
    const from = main.findIndex((line) => line.includes("config.Load()"));
    const to = main.findIndex((line, index) => index > from && /httpserver\.New\(|server := &http\.Server/.test(line));
    const steps = from >= 0 && to > from
      ? main.slice(from, to)
        .map((line) => line.trim())
        .filter((line) => line
          && !/^(if err != nil \{|\}|os\.Exit\(1\)|log\.Error\(|\/\/|defer (stop|cancel)\(\))/.test(line))
      : [];
    const defers = main
      .map((line) => line.trim())
      .filter((line) => line.startsWith("defer ") && !/^defer (stop|cancel)\(\)$/.test(line))
      .reverse();
    const timeout = /context\.WithTimeout\(context\.Background\(\), (\d+)\*time\.Second\)/.exec(main.join("\n"))?.[1];
    sections.push(
      `${code("cmd/api/main.go")} validates configuration and constructs every dependency before the listener starts. Any failure exits with code 1 before the server takes traffic. In order:`,
      fence("go", steps),
      bullets([
        "Then it builds the router and starts the HTTP server.",
        `On SIGINT or SIGTERM (or if the listener fails) it drains the server with http.Server.Shutdown${timeout ? ` and a ${timeout}-second deadline` : ""}.`,
        defers.length
          ? `Deferred cleanups then run in reverse order of construction: ${defers.map((line) => code(line)).join(", then ")}.`
          : "No dependency needs explicit cleanup.",
        "Database migrations are an explicit operational step, never run by the API process.",
        ...(project.files.has("cmd/worker/main.go")
          ? [`${code("cmd/worker/main.go")} is a separate process with its own signal handling.`]
          : []),
      ]),
    );
  }

  if (sections.length === 0) {
    sections.push(
      "This project is a frontend only. The framework owns startup and shutdown (its dev server in development, its build output in production); there are no application startup steps or shutdown hooks to keep in order.",
    );
  }
  return sections.filter(Boolean).join("\n\n");
}

function configuration(context: RenderContext): string {
  const { project, config } = context;
  const envFiles = [...project.files].filter((file) => path.posix.basename(file) === ".env.example").sort();
  const rows = envFiles.map((file) => [code(file), readEnvKeys(project.text(file)).map(code).join(", ")]);
  const lines: string[] = [];
  if (rows.length) {
    lines.push(
      `Each ${code(".env.example")} lists every variable its package reads. Copy it to ${code(".env")} (Git ignores ${code(".env")}) and never commit real values.`,
      table(["File", "Variables"], rows),
    );
  } else {
    lines.push("The project reads no environment variables yet.");
  }
  const readers: string[] = [];
  const server = expressServer(context);
  if (server) {
    const env = firstExisting(project, backendDirectory(config) ?? "", ["src/lib/env.ts", "src/lib/env.js"]);
    readers.push(`The backend reads its environment through process.env after dotenv loads ${code(".env")}${env ? `; ${code(env)} validates PORT and CORS_ORIGIN` : ""}. An empty PORT means 4000.`);
  }
  const frontend = frontendDirectory(config);
  if (frontend !== undefined && project.files.has(joinPath(frontend, ".env.example"))) {
    readers.push("Frontend variables with a public prefix (NEXT_PUBLIC_, VITE_, PUBLIC_) are compiled into the browser bundle; they must never hold secrets.");
  }
  if (config.projectType === "pro-backend" && config.pro.stack === "python-django") {
    readers.push(
      `Settings live in ${code("config/settings/")}: base settings plus one module each for development, production and test. DJANGO_SETTINGS_MODULE chooses one. The process reads its environment directly and does not load ${code(".env")} by itself; production refuses to start without its secrets.`,
    );
  }
  if (config.projectType === "pro-backend" && config.pro.stack === "go-gin" && project.files.has("internal/config/config.go")) {
    readers.push(
      `${code("internal/config/config.go")} reads and validates every variable at startup. The process does not load ${code(".env")} by itself; production refuses to start without its secrets.`,
    );
  }
  readers.push(`${code("praxis.config.json")} records the choices this project was generated from, the Praxis version and the resolved modules. Nothing reads it at runtime.`);
  lines.push(bullets(readers));
  return lines.join("\n\n");
}

function infrastructure(context: RenderContext): string | undefined {
  const { project } = context;
  const lines: string[] = [];
  const compose = project.text("docker-compose.yml");
  if (compose !== undefined) {
    const services = readComposeServices(compose);
    lines.push(
      `${code("docker-compose.yml")} is the local topology (services: ${list(services)}). It binds published ports to 127.0.0.1 and its credentials are local-development defaults. Containers wait for healthy dependencies, but each application still owns its own readiness and migrations.`,
    );
  }
  const dockerfiles = [...project.files].filter((file) => /(^|\/)Dockerfile(\.\w+)?$/.test(file)).sort();
  if (dockerfiles.length) lines.push(`Images: ${dockerfiles.map(code).join(", ")}.`);
  const platforms = [...project.files]
    .filter((file) => /(^|\/)(vercel\.json|netlify\.toml|railway\.json|render\.yaml)$/.test(file))
    .sort();
  if (platforms.length) lines.push(`Platform settings: ${platforms.map(code).join(", ")}.`);
  if (project.directories.has("k8s")) {
    lines.push(`${code("k8s/")} holds the Kubernetes manifests${project.files.has("k8s/README.md") ? `; read ${code("k8s/README.md")} before applying them` : ""}. Kubernetes owns workloads and rollouts; probes match the application's health routes.`);
  }
  if (project.directories.has("infra/terraform")) {
    lines.push(`${code("infra/terraform/")} provisions the cloud resources${project.files.has("infra/terraform/README.md") ? `; read ${code("infra/terraform/README.md")} first` : ""}. Terraform does not deploy the application or run migrations.`);
  }
  if (project.files.has("docs/operations.md")) {
    lines.push(`${code("docs/operations.md")} is the runbook: migrations, rollback, backup and restore, scaling and the production checklist.`);
  }
  if (lines.length === 0) return undefined;
  return `## Infrastructure\n\n${bullets(lines)}`;
}

function composedModules(context: RenderContext): string {
  const intro = `Praxis composed these modules, in this order (also recorded as modules in ${code("praxis.config.json")}). Each entry lists what that module wrote into this project.`;
  const entries = context.contributions.map((module) => {
    const lines: string[] = [];
    const files = summarizePaths(module.files);
    if (files.length) {
      lines.push(`Files: ${files.map((item) => item.count ? `${code(`${item.path}/`)} (${item.count} files)` : code(item.path)).join(", ")}`);
    }
    const packages = [...module.dependencies, ...module.devDependencies.map((name) => `${name} (dev)`)];
    if (packages.length) lines.push(`Packages: ${packages.join(", ")}`);
    if (module.scripts.length) lines.push(`Scripts: ${module.scripts.map(code).join(", ")}`);
    if (module.env.length) lines.push(`Environment: ${module.env.map(code).join(", ")}`);
    if (module.patched.length) {
      lines.push(`Patched: ${module.patched.map((item) =>
        `${code(item.file)}${item.anchors.length ? ` (at ${item.anchors.map((anchor) => `@praxis:${anchor}`).join(", ")})` : ""}`).join(", ")}`);
    }
    return `### ${module.id}\n\n${moduleSummary(module.id)}.\n\n${bullets(lines.length ? lines : ["Nothing beyond the files of the modules above"])}`;
  });
  return [intro, ...entries].join("\n\n");
}

function furtherReading(context: RenderContext): string {
  const pages = new Map<string, string[]>();
  for (const id of context.modules) {
    const page = pageForModule(id);
    if (!page) continue;
    pages.set(page, [...(pages.get(page) ?? []), id]);
  }
  const extending = "docs/extending-generated-projects.md";
  const rows = [...pages.entries()].map(([page, ids]) => `[${titleOf(page)}](${wikiUrl(page)}): ${ids.join(", ")}`);
  rows.push(`[Extending generated projects](${wikiUrl(extending)})`);
  return `The Praxis wiki explains the templates behind these modules in more depth:\n\n${bullets(rows)}`;
}

function titleOf(page: string): string {
  return wikiUrl(page).replace(/^.*\/wiki\//, "").replace(/-/g, " ");
}
