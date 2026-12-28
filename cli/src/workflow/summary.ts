import { existsSync } from "node:fs";
import path from "node:path";
import { AnswerKey, questionFor } from "../cli/catalog";
import { shellArgument } from "../cli/text";
import { Capability, resolveCapabilities } from "../config/capabilities";
import { LegacyPraxisConfig, PraxisConfig } from "../config/schema";
import type { ProjectCommand } from "../generator/generate";
import { flowSteps } from "./runCreate";
import { proNextSteps } from "./proNextSteps";

/**
 * What the terminal shows around a create run: the plan before anything is
 * written, the command that makes the same project without prompts, and the
 * next steps afterwards. Plain strings, no ANSI codes; the reporter colours
 * them. The --json document is built elsewhere and does not use these.
 */

export const DOCS_URL = "https://praxissflow.netlify.app/docs";

function label(key: AnswerKey, value: string): string {
  return questionFor(key).values.find((item) => item.value === value)?.label ?? value;
}

const PROJECT_TYPE_LABELS: Record<string, string> = {
  fullstack: "Full-stack",
  frontend: "Frontend",
  backend: "Backend",
};

/** One line per choice, as [label, value] rows. */
export function describeConfig(config: PraxisConfig): Array<[string, string]> {
  if (config.projectType === "pro-backend") {
    const { pro } = config;
    const requested = new Set<string>(pro.requestedCapabilities);
    const added = pro.resolvedCapabilities.filter((capability) => !requested.has(capability));
    const capabilities = pro.resolvedCapabilities.length === 0
      ? "none (the core API only)"
      : pro.requestedCapabilities.join(", ") + (added.length ? ` (adds ${added.join(", ")})` : "");
    if (config.frontend) {
      // A Django or Gin backend beside a frontend (spec 8).
      const ui = config.frontend.ui?.mode === "template"
        ? `${label("ui", config.frontend.ui.style)} landing page`
        : "starter page";
      const deployment = config.deployment ?? [];
      return [
        ["Project", `Full-stack, ${label("language", config.language ?? "typescript")}`],
        ["Frontend", `${label("framework", config.frontend.framework)}, Tailwind + shadcn/ui, ${ui}`],
        ["Backend", `${label("stack", pro.stack)}, PostgreSQL`],
        ["Capabilities", capabilities],
        ...(pro.cloud ? [["Cloud", label("cloud", pro.cloud)] as [string, string]] : []),
        ["Deploy", deployment.length ? deployment.map((target) => label("deploy", target)).join(", ") : "none"],
        ["Packages", label("packageManager", config.packageManager ?? "npm")],
      ];
    }
    return [
      ["Project", `Server backend: ${label("stack", pro.stack)}`],
      ["Capabilities", capabilities],
      ...(pro.cloud ? [["Cloud", label("cloud", pro.cloud)] as [string, string]] : []),
      ...(config.deployment?.length
        ? [["Deploy", config.deployment.map((target) => label("deploy", target)).join(", ")] as [string, string]]
        : []),
    ];
  }
  const rows: Array<[string, string]> = [
    ["Project", `${PROJECT_TYPE_LABELS[config.projectType]}, ${label("language", config.language)}`],
  ];
  if (config.frontend) {
    const ui = config.frontend.ui?.mode === "template"
      ? `${label("ui", config.frontend.ui.style)} landing page`
      : "starter page";
    rows.push(["Frontend", `${label("framework", config.frontend.framework)}, Tailwind + shadcn/ui, ${ui}`]);
  }
  if (config.backend) {
    const { database, auth, cache, server } = config.backend;
    const options = [
      ...(server?.auth?.social ? ["social sign-in"] : []),
      ...(server?.auth?.fineGrained ? ["fine-grained permissions"] : []),
    ];
    const parts = [
      "Express",
      database === "none" ? "no database" : label("database", database),
      auth === "none" ? "no auth" : auth === "self-hosted" ? "JWT auth" : /auth$/i.test(label("auth", auth)) ? label("auth", auth) : `${label("auth", auth)} auth`,
      ...options,
      // In 2.0 Redis is the redis-cache capability. A backend with more than
      // that (the server view) gets its own Capabilities row.
      ...(server ? [] : [cache === "none" ? "no capabilities" : "Redis caching"]),
    ];
    rows.push(["Backend", parts.join(", ")]);
    if (server) {
      const { requested, adds } = expressCapabilities(config.backend);
      const list = requested.length ? requested.join(", ") : "none";
      rows.push(["Capabilities", adds.length ? `${list} (adds ${adds.join(", ")})` : list]);
      if (server.infrastructure.terraform) rows.push(["Cloud", label("cloud", server.infrastructure.terraform)]);
    }
  }
  if (config.serverless) {
    const { platform, auth, capabilities, environments } = config.serverless;
    const parts = [
      `${label("platform", platform)} (serverless)`,
      auth.provider === "clerk" ? "Clerk auth" : "platform auth",
      capabilities.resolved.length ? capabilities.resolved.join(", ") : "no capabilities",
      `environments ${environments.join(", ")}`,
    ];
    rows.push(["Backend", parts.join(", ")]);
  }
  rows.push([
    "Deploy",
    config.deployment.length ? config.deployment.map((target) => label("deploy", target)).join(", ") : "none",
  ]);
  rows.push(["Packages", label("packageManager", config.packageManager)]);
  return rows;
}

/**
 * What an Express backend asked for (capabilities, then the infrastructure
 * chosen outright) and what those bring with them. Authentication is named in
 * the Backend row, so its capabilities are in neither list.
 */
function expressCapabilities(backend: NonNullable<LegacyPraxisConfig["backend"]>): { requested: Capability[]; adds: Capability[] } {
  const { server, cache, auth } = backend;
  const requested = [...(server?.requested ?? (cache === "redis" ? ["redis-cache" as const] : []))];
  const { kubernetes, terraform } = server?.infrastructure ?? { kubernetes: false, terraform: null };
  if (kubernetes) requested.push("kubernetes");
  if (terraform) requested.push("terraform");
  const signIn: Capability[] = [
    ...(auth === "self-hosted" ? ["jwt-auth" as const] : []),
    ...(server?.auth?.social ? ["social-auth" as const] : []),
    ...(server?.auth?.fineGrained ? ["fine-grained-auth" as const] : []),
  ];
  const unique = [...new Set(requested)];
  const adds = resolveCapabilities([...signIn, ...unique])
    .filter((capability) => !unique.includes(capability) && !signIn.includes(capability));
  return { requested: unique, adds };
}

/**
 * The answer flags that create the same project without prompts. Every
 * answer is spelled out, so the command keeps its meaning when defaults change.
 */
export function configToArguments(config: PraxisConfig): string[] {
  const args: string[] = [config.name];
  // The 2.0 flags, so the command runs without deprecation notices.
  if (config.projectType === "pro-backend") {
    const { pro } = config;
    args.push("--type", config.frontend ? "fullstack" : "backend", "--stack", pro.stack === "python-django" ? "django" : "gin");
    if (config.frontend) {
      args.push("--language", config.language ?? "typescript", "--framework", config.frontend.framework);
      const ui = config.frontend.ui;
      args.push("--ui", ui?.mode === "template" ? ui.style : "starter");
    }
    args.push("--auth", pro.requestedCapabilities.includes("jwt-auth") || pro.requestedCapabilities.includes("fine-grained-auth") ? "jwt" : "none");
    args.push("--capabilities", pro.requestedCapabilities.length ? pro.requestedCapabilities.join(",") : "none");
    if (pro.cloud) args.push("--cloud", pro.cloud);
    if (config.deployment?.length) args.push("--deploy", config.deployment.join(","));
    if (config.frontend) args.push("--pm", config.packageManager ?? "npm");
  } else {
    args.push("--type", config.projectType, "--language", config.language);
    if (config.frontend) {
      args.push("--framework", config.frontend.framework);
      const ui = config.frontend.ui;
      args.push("--ui", ui?.mode === "template" ? ui.style : "starter");
    }
    if (config.backend) {
      const { server, cache } = config.backend;
      const options = [...(server?.auth?.social ? ["social"] : []), ...(server?.auth?.fineGrained ? ["fine-grained"] : [])];
      const { kubernetes, terraform } = server?.infrastructure ?? { kubernetes: false, terraform: null };
      // --infrastructure names one; a project with both lists them as capabilities.
      const capabilities: Capability[] = [...new Set<Capability>([
        ...(server?.requested ?? (cache === "redis" ? ["redis-cache" as const] : [])),
        ...(kubernetes && terraform ? ["kubernetes" as const, "terraform" as const] : []),
      ])];
      args.push(
        "--database", config.backend.database,
        "--auth", config.backend.auth === "self-hosted" ? "jwt" : config.backend.auth,
        ...(options.length ? ["--auth-options", options.join(",")] : []),
        "--capabilities", capabilities.length ? capabilities.join(",") : "none",
        ...(kubernetes !== Boolean(terraform) ? ["--infrastructure", terraform ? "terraform" : "kubernetes"] : []),
        ...(terraform ? ["--cloud", terraform] : []),
      );
    }
    if (config.serverless) {
      const { platform, auth, capabilities, environments } = config.serverless;
      const options = [...(auth.social ? ["social"] : []), ...(auth.fineGrained ? ["fine-grained"] : [])];
      args.push(
        "--architecture", "serverless",
        "--platform", platform,
        "--auth", auth.provider,
        "--auth-options", options.length ? options.join(",") : "none",
        "--capabilities", capabilities.requested.length ? capabilities.requested.join(",") : "none",
        "--environments", environments.join(","),
      );
    }
    args.push("--deploy", config.deployment.length ? config.deployment.join(",") : "none");
    args.push("--pm", config.packageManager);
  }
  if (config.installDependencies === false) args.push("--no-install");
  if (config.initializeGit === false) args.push("--no-git");
  return args;
}

export function configToCommand(config: PraxisConfig, program = "npx praxiflow"): string {
  return [program, ...configToArguments(config).map(shellArgument)].join(" ");
}

/**
 * A command split into shell lines of at most `width` characters, each but
 * the last ending in " \\", with a flag and its value kept together.
 */
export function wrapCommand(command: string, width: number): string[] {
  const words = command.split(" ");
  const groups: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    const next = words[index + 1];
    if (word.startsWith("--") && next !== undefined && !next.startsWith("-")) {
      groups.push(`${word} ${next}`);
      index += 1;
    } else {
      groups.push(word);
    }
  }
  const lines: string[] = [];
  let line = "";
  for (const group of groups) {
    const indent = lines.length ? "  " : "";
    if (line && (indent + line + " " + group).length + 2 > width) {
      lines.push(line);
      line = group;
    } else {
      line = line ? `${line} ${group}` : group;
    }
  }
  if (line) lines.push(line);
  return lines.map((text, index) => `${index ? "  " : ""}${text}${index < lines.length - 1 ? " \\" : ""}`);
}

/** A local service the backend needs before it starts, with the README's command for one. */
function localServices(config: LegacyPraxisConfig): string[] {
  if (!config.backend) return [];
  // Every Express backend has PostgreSQL; docker-compose.yml runs it (and Redis
  // with the redis-cache capability) on 127.0.0.1 with the URLs .env expects.
  const redis = config.backend.cache === "redis";
  return [
    `# PostgreSQL${redis ? " and Redis" : ""} for development, from docker-compose.yml (the API will not start without ${redis ? "them" : "it"}):`,
    `docker compose up -d --wait postgres${redis ? " redis" : ""}`,
  ];
}

/**
 * The next steps a person copies into a shell: the same commands as the
 * --json document's nextSteps, with the local services the backend needs
 * placed before the first command that uses them. Comments start with "#".
 */
export function humanNextSteps(
  config: PraxisConfig,
  destination: string,
  cwd: string = process.cwd(),
  exists: (file: string) => boolean = existsSync,
): string[] {
  const relative = path.relative(cwd, destination) || ".";
  const cd = relative === "." ? [] : [`cd ${shellArgument(relative)}`];
  if (config.projectType === "pro-backend") return [...cd, ...proNextSteps(config)];
  const steps = flowSteps(config, destination, exists);
  const services = localServices(config);
  if (services.length) {
    const first = steps.findIndex((step) => /\brun (migrate|dev)\b/.test(step));
    steps.splice(first < 0 ? steps.length : first, 0, ...services);
  }
  return [...cd, ...steps];
}

/** Where to go after the first run. */
export function learnMore(config: PraxisConfig, destination: string, cwd: string = process.cwd()): Array<[string, string]> {
  const relative = path.relative(cwd, destination) || ".";
  const file = (name: string) => (relative === "." ? name : `${relative}/${name}`);
  return [
    [file("README.md"), "how to run, test and deploy it"],
    [file("AGENTS.md"), "rules and commands for you and your coding agent"],
    ["praxiflow add", config.projectType === "pro-backend" ? "capabilities you can add later" : "modules you can add later"],
    ["praxiflow doctor", "check the project against praxis.config.json"],
    ["Docs", DOCS_URL],
  ];
}

/** `cd <project> && <each command>`: what finishes a setup that stopped. */
export function finishCommand(
  destination: string,
  steps: readonly Pick<ProjectCommand, "command" | "args">[],
  cwd: string = process.cwd(),
): string {
  const relative = path.relative(cwd, destination);
  const folder = relative && !relative.startsWith("..") ? relative : destination;
  return [`cd ${shellArgument(folder)}`, ...steps.map((step) => [step.command, ...step.args].map(shellArgument).join(" "))].join(" && ");
}
