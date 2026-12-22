import {
  AUTH_CAPABILITIES,
  Capability,
  CLOUD_PROVIDERS,
  isCapability,
  RECOMMENDED_CAPABILITIES,
  resolveCapabilities,
  serverlessRefusal,
  ServerlessPlatform,
} from "../config/capabilities";
import { legacyNotices } from "../config/normalize";
import { UnsupportedValueError, unsupportedValue } from "../config/suggest";
import { SCHEMA_VERSION_4 } from "../config/v4";
import { AnswerKey, allowedValues, CLUSTER_ONLY_RECOMMENDED, currentValues, ProjectKind, questionFor } from "./catalog";
import { UsageError } from "./terminal";

/**
 * Answers given as flags (--type, --stack, ...). Each one answers the builder
 * question of the same name. Values are checked when the flag is parsed;
 * combinations are checked by the configuration validator.
 */
export interface AnswerFlags {
  type?: string;
  architecture?: string;
  stack?: string;
  platform?: string;
  language?: string;
  framework?: string;
  styling?: string;
  ui?: string;
  backend?: string;
  database?: string;
  auth?: string;
  authOptions?: string[];
  cache?: string;
  capabilities?: string[];
  infrastructure?: string;
  cloud?: string;
  environments?: string[];
  deploy?: string[];
  packageManager?: string;
}

/** Other spellings of a value, mapped without a notice. */
const ALIASES: Partial<Record<AnswerKey, Record<string, string>>> = {
  type: { "full-stack": "fullstack" },
  language: { ts: "typescript", js: "javascript" },
  framework: { nextjs: "next", "next.js": "next", react: "vite" },
  database: { postgresql: "postgres", pg: "postgres" },
  stack: { python: "django", go: "gin", golang: "gin", node: "express" },
  auth: { "built-in": "jwt" },
  authOptions: { "social-auth": "social", "fine-grained-auth": "fine-grained" },
};

/** Deprecated 1.x spellings and the value each stands for; the notice text comes from the catalog. */
const DEPRECATED_TO: Partial<Record<AnswerKey, Record<string, string>>> = {
  stack: { "python-django": "django", "go-gin": "gin" },
  auth: { "self-hosted": "jwt" },
};

const MONGO_REMOVED =
  "MongoDB is no longer offered in Praxis 2.0: PostgreSQL is the only server database. For document-style data use --architecture serverless --platform convex";

/** Values 2.0 removed, with the reason and what to use instead. */
const REMOVED: Partial<Record<AnswerKey, Record<string, string>>> = {
  database: {
    mongo: MONGO_REMOVED,
    mongodb: MONGO_REMOVED,
    none: "every server backend includes PostgreSQL in Praxis 2.0, so --database none is no longer offered",
  },
  cache: { memcached: "Memcached is no longer offered in Praxis 2.0: use --capabilities redis-cache" },
};

/** A flag value that is not allowed; exits with code 2 and lists the valid values. */
export class InvalidFlagValueError extends UsageError {
  constructor(readonly flag: string, readonly cause: UnsupportedValueError) {
    super(cause.message);
    this.name = "InvalidFlagValueError";
  }
  get validValues(): readonly string[] {
    return this.cause.validValues;
  }
  get value(): unknown {
    return this.cause.value;
  }
  get suggestion(): string | undefined {
    return this.cause.suggestion;
  }
}

/**
 * Normalizes and checks one flag value (or each item of a list flag). A
 * deprecated 1.x spelling is accepted and adds a one-line notice to
 * `notices`; a removed value fails with the reason and the replacement.
 */
export function parseAnswer(key: AnswerKey, raw: string, notices?: string[]): string | string[] {
  const question = questionFor(key);
  const allowed = allowedValues(key);
  const offered = currentValues(key);
  if (question.deprecated) addNotice(notices, `${question.flag} is deprecated: ${question.deprecated}.`);
  const one = (value: string): string => {
    const lowered = value.trim().toLowerCase();
    const removed = REMOVED[key]?.[lowered];
    if (removed) {
      throw new InvalidFlagValueError(
        question.flag,
        new UnsupportedValueError(`${question.flag} ${lowered}: ${removed}`, undefined, offered, undefined),
      );
    }
    const normalized = ALIASES[key]?.[lowered] ?? lowered;
    if (!allowed.includes(normalized)) {
      throw new InvalidFlagValueError(
        question.flag,
        unsupportedValue(`${question.flag} value is unsupported`, value.trim(), offered),
      );
    }
    const deprecated = question.values.find((item) => item.value === normalized)?.deprecated;
    if (deprecated) addNotice(notices, `${question.flag} ${normalized} is deprecated: ${deprecated}.`);
    return DEPRECATED_TO[key]?.[normalized] ?? normalized;
  };
  if (!question.multiple) return one(raw);
  const items = raw.split(",").map((item) => item.trim()).filter(Boolean);
  if (items.length === 0) {
    throw new UsageError(`${question.flag} needs at least one value. Valid values: ${offered.join(", ")}`);
  }
  return items.map(one);
}

function addNotice(notices: string[] | undefined, message: string): void {
  if (notices && !notices.includes(message)) notices.push(message);
}

export function hasAnswers(answers: AnswerFlags | undefined): boolean {
  return Boolean(answers) && Object.values(answers!).some((value) => value !== undefined);
}

/** The capabilities the interactive builder pre-ticks for the given selection. */
export function recommendedCapabilities(selection: readonly string[] = []): Capability[] {
  const clustered = selection.includes("kubernetes") || selection.includes("terraform");
  return RECOMMENDED_CAPABILITIES.filter(
    (capability) => clustered || !CLUSTER_ONLY_RECOMMENDED.includes(capability),
  );
}

/** Expands "recommended" and "none" in a --capabilities list. */
export function expandCapabilities(list: readonly string[]): Capability[] {
  if (list.includes("none")) {
    if (list.length > 1) {
      throw new UsageError('--capabilities none cannot be combined with other capabilities');
    }
    return [];
  }
  const explicit = list.filter((item) => item !== "recommended");
  const expanded = list.includes("recommended")
    ? [...recommendedCapabilities(explicit), ...explicit]
    : [...explicit];
  const unique: Capability[] = [];
  for (const item of expanded) {
    if (isCapability(item) && !unique.includes(item)) unique.push(item);
  }
  return unique;
}

type Raw = Record<string, unknown>;

function asObject(value: unknown): Raw | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : undefined;
}

function asList(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : undefined;
}

/**
 * What a base configuration states, in version 4 terms. The base may be a
 * 1.x or a version 4 record, complete or partial (a team preset).
 */
interface Base {
  common: Raw;
  shape?: string;
  frontend?: Raw;
  backend?: Raw;
  /** A 1.x base's deployment list, split by placeDeployment like --deploy. */
  deploy?: string[];
  /** A 1.x Pro base's capability list (authentication and infrastructure ones included) and cloud. */
  proList?: string[];
  proCloud?: string;
  /** The base is a 1.x Pro record: its defaults are the 1.x Pro defaults. */
  legacyPro: boolean;
  packageManager?: unknown;
  packageManagerVersion?: unknown;
}

function readBase(input: Raw): Base {
  const common: Raw = {};
  for (const key of ["$schema", "praxisVersion", "name", "installDependencies", "initializeGit"]) {
    if (input[key] !== undefined) common[key] = input[key];
  }
  if (!("projectType" in input) || "shape" in input) {
    return {
      common,
      shape: input.shape as string | undefined,
      frontend: asObject(input.frontend),
      backend: asObject(input.backend),
      legacyPro: false,
      packageManager: input.packageManager,
      packageManagerVersion: input.packageManagerVersion,
    };
  }
  if (input.projectType === "pro-backend") {
    const pro = asObject(input.pro) ?? {};
    const stack = pro.stack === "python-django" ? "django" : pro.stack === "go-gin" ? "gin" : pro.stack;
    return {
      common,
      shape: "backend",
      backend: { architecture: "server", ...(stack !== undefined ? { stack } : {}) },
      proList: asList(pro.requestedCapabilities),
      proCloud: typeof pro.cloud === "string" ? pro.cloud : undefined,
      legacyPro: true,
    };
  }
  const frontend = asObject(input.frontend);
  const backend = asObject(input.backend);
  return {
    common,
    shape: input.projectType as string | undefined,
    frontend: frontend || input.language !== undefined
      ? { ...(frontend ?? {}), ...(input.language !== undefined ? { language: input.language } : {}) }
      : undefined,
    backend: backend
      ? {
          architecture: "server",
          stack: "express",
          ...(backend.auth !== undefined
            ? { auth: { provider: backend.auth === "self-hosted" ? "jwt" : backend.auth } }
            : {}),
          ...(backend.cache !== undefined
            ? { capabilities: { requested: backend.cache === "redis" || backend.cache === "memcached" ? ["redis-cache"] : [] } }
            : {}),
        }
      : undefined,
    deploy: asList(input.deployment),
    legacyPro: false,
    packageManager: input.packageManager,
    packageManagerVersion: input.packageManagerVersion,
  };
}

export interface AppliedAnswers {
  /** A schema version 4 configuration, not yet validated. */
  config: Raw;
  /** What changed on the way from a 1.x base or 1.x flag values, one sentence each. */
  notices: string[];
}

/**
 * Builds a schema version 4 configuration from answer flags on top of an
 * optional base (a loaded configuration file or preset of any version). A
 * flag always wins over the base; a question neither answers takes the
 * builder's default. The result is not yet validated: validateConfig reports
 * invalid combinations with the valid values.
 */
export function applyAnswers(answers: AnswerFlags = {}, base: Raw = {}): Raw {
  return applyAnswersWithNotices(answers, base).config;
}

export function applyAnswersWithNotices(answers: AnswerFlags = {}, input: Raw = {}): AppliedAnswers {
  const notices = legacyNotices(input);
  const base = readBase(input);
  const legacyProFlag = answers.type === "pro";
  const shape = (legacyProFlag ? "backend" : answers.type) ?? base.shape ?? "fullstack";
  assertAnswersApply(answers, shape as ProjectKind);

  const config: Raw = { ...base.common, schemaVersion: SCHEMA_VERSION_4 };
  delete config.name;
  if (base.common.name !== undefined) config.name = base.common.name;
  config.shape = shape;

  let backend: Raw | undefined;
  if (shape !== "frontend") {
    if (answers.language === "javascript" && shape === "backend") {
      notices.push("Server backends are TypeScript only in Praxis 2.0: --language javascript is ignored for a backend-only project.");
    }
    backend = buildBackend(answers, base, legacyProFlag);
    config.backend = backend;
  }
  let frontend: Raw | undefined;
  if (shape !== "backend") {
    const from = base.frontend ?? {};
    frontend = {
      framework: answers.framework ?? from.framework ?? "next",
      language: answers.language ?? from.language ?? "typescript",
      styling: answers.styling ?? from.styling ?? "tailwind-shadcn",
      ui: answers.ui
        ? answers.ui === "starter" ? { mode: "starter" } : { mode: "template", style: answers.ui }
        : from.ui ?? { mode: "starter" },
      deployment: asList(from.deployment) ?? [],
    };
    config.frontend = frontend;
  }
  placeDeployment(answers.deploy ? answers.deploy.filter((target) => target !== "none") : base.deploy, backend, frontend);

  const nodeParts = Boolean(frontend) || backend?.architecture === "serverless" || backend?.stack === "express";
  if (nodeParts) {
    config.packageManager = answers.packageManager ?? base.packageManager ?? "npm";
    // The recorded release belongs to the recorded package manager: keep it
    // only while the package manager stays the same.
    if (base.packageManagerVersion !== undefined && config.packageManager === base.packageManager) {
      config.packageManagerVersion = base.packageManagerVersion;
    }
  } else if (answers.packageManager !== undefined) {
    throw new UsageError(
      `--package-manager applies to the Node parts of a project, and a ${String(backend?.stack)} backend on its own has none. Remove --package-manager.`,
    );
  }
  return { config, notices };
}

/** Express, Django/Gin and serverless: a backend that changes family starts from that family's defaults. */
type Family = "express" | "pro" | "serverless";

function familyOf(backend: Raw | undefined): Family | undefined {
  if (!backend) return undefined;
  if (backend.architecture === "serverless") return "serverless";
  return backend.stack === "django" || backend.stack === "gin" ? "pro" : "express";
}

function buildBackend(answers: AnswerFlags, base: Base, legacyProFlag: boolean): Raw {
  const baseBackend = base.backend ?? {};
  const architecture = answers.architecture
    ?? (answers.stack || answers.backend || legacyProFlag ? "server" : undefined)
    ?? (answers.platform || answers.environments ? "serverless" : undefined)
    ?? baseBackend.architecture
    ?? "server";
  if (architecture === "serverless") return buildServerless(answers, baseBackend);

  const baseStack = baseBackend.architecture === "serverless" ? undefined : baseBackend.stack;
  const stack = answers.stack
    ?? answers.backend
    ?? (legacyProFlag ? (baseStack === "django" || baseStack === "gin" ? baseStack : "django") : baseStack)
    ?? "express";
  const family = familyOf({ architecture: "server", stack });
  const same = familyOf(base.backend ?? { architecture: "server", stack: "express" }) === family;
  const from = same ? baseBackend : {};
  const proList = same ? base.proList : undefined;
  const legacyDefaults = legacyProFlag || (same && base.legacyPro);

  // --capabilities, like 1.x, may list the authentication and infrastructure capabilities too.
  const listed = answers.capabilities ? expandCapabilities(answers.capabilities) : proList?.filter(isCapability);
  const fromList = answers.capabilities !== undefined || proList !== undefined;
  let requested: string[] = listed
    ? listed.filter((item) => !CHOSEN_ELSEWHERE.includes(item))
    : asList(asObject(from.capabilities)?.requested)
      // Django and Gin start from the recommended set, as 1.x Pro did; Express
      // and the serverless platforms start from none, as 1.x Express did
      // (--capabilities recommended selects the builder's set).
      ?? (family === "pro" ? recommendedCapabilities() : []);
  if (answers.cache !== undefined) {
    requested = requested.filter((capability) => capability !== "redis-cache");
    if (answers.cache === "redis") requested = ["redis-cache", ...requested];
  }

  // A capability list adds the authentication and infrastructure answers it
  // names. With 1.x Pro (--type pro, or a pro-backend base) the list is the
  // whole selection, so what it leaves out is off.
  const whole = fromList && legacyDefaults;
  const listedHas = (capability: string): true | undefined => (listed?.includes(capability as Capability) ? true : undefined);
  const baseAuth = asObject(from.auth) ?? {};
  const provider = answers.auth
    ?? (listedHas("jwt-auth") || listedHas("fine-grained-auth") ? "jwt" : undefined)
    ?? (whole ? "none" : undefined)
    ?? baseAuth.provider
    ?? (legacyDefaults ? "none" : "jwt");
  if (answers.auth && answers.auth !== "jwt" && listed?.includes("jwt-auth")) {
    throw new UsageError(`--capabilities jwt-auth chooses the built-in JWT accounts, and --auth ${answers.auth} chooses another provider: pass one of them.`);
  }
  const options = authOptions(answers, whole ? {} : baseAuth, listed);

  const baseInfrastructure = whole ? {} : asObject(from.infrastructure) ?? {};
  let kubernetes: boolean;
  let terraform: boolean;
  if (answers.infrastructure) {
    kubernetes = answers.infrastructure === "kubernetes";
    terraform = answers.infrastructure === "terraform";
  } else {
    kubernetes = listedHas("kubernetes") ?? baseInfrastructure.kubernetes === true;
    terraform = listedHas("terraform") ?? typeof baseInfrastructure.terraform === "string";
  }
  // Terraform chosen, or implied by a capability (edge-protection, ...), takes the cloud.
  const roots = [
    ...requested,
    ...(provider === "jwt" ? ["jwt-auth"] : []),
    ...(options.fineGrained ? ["fine-grained-auth"] : []),
    ...(kubernetes ? ["kubernetes"] : []),
    ...(terraform ? ["terraform"] : []),
  ].filter(isCapability);
  const needsTerraform = terraform || resolveCapabilities(roots).includes("terraform");
  if (!needsTerraform && answers.cloud !== undefined) {
    throw new UsageError("--cloud is only used when Terraform is part of the project: add --infrastructure terraform, or remove --cloud.");
  }
  const cloud = answers.cloud
    ?? (typeof baseInfrastructure.terraform === "string" ? baseInfrastructure.terraform : undefined)
    ?? (same ? base.proCloud : undefined);
  // Chosen outright, Terraform has nowhere to record a missing cloud; an
  // implied one is left to the validator, which names the capability.
  if (terraform && cloud === undefined) {
    throw unsupportedValue("Terraform needs a cloud: pass --cloud", undefined, CLOUD_PROVIDERS);
  }

  return {
    architecture: "server",
    stack,
    database: answers.database ?? from.database ?? "postgres",
    auth: { provider, ...options },
    capabilities: { requested },
    infrastructure: { kubernetes, terraform: needsTerraform ? cloud ?? null : null },
    deployment: asList(from.deployment) ?? [],
  };
}

const CHOSEN_ELSEWHERE: readonly string[] = [...AUTH_CAPABILITIES, "kubernetes", "terraform"];

function buildServerless(answers: AnswerFlags, baseBackend: Raw): Raw {
  const same = baseBackend.architecture === "serverless";
  const from = same ? baseBackend : {};
  const platform = (answers.platform ?? from.platform ?? "convex") as ServerlessPlatform;
  const listed = answers.capabilities ? expandCapabilities(answers.capabilities) : undefined;
  for (const capability of listed ?? []) {
    if (capability === "jwt-auth" || capability === "kubernetes" || capability === "terraform") {
      throw new UsageError(`--capabilities ${capability}: ${serverlessRefusal(capability, platform)}.`);
    }
  }
  const baseAuth = asObject(from.auth) ?? {};
  const environments = answers.environments ?? asList(from.environments) ?? ["dev", "prod"];
  return {
    architecture: "serverless",
    platform,
    auth: { provider: answers.auth ?? baseAuth.provider ?? "platform", ...authOptions(answers, baseAuth, listed) },
    capabilities: {
      requested: listed
        ? listed.filter((item) => !CHOSEN_ELSEWHERE.includes(item))
        : asList(asObject(from.capabilities)?.requested) ?? [],
    },
    // dev and prod are always there; --environments preview adds the third.
    environments: [...new Set(["dev", "prod", ...environments])],
  };
}

/** --auth-options decides; otherwise a capability list adds what it names to the base's answers. */
function authOptions(answers: AnswerFlags, baseAuth: Raw, listed: readonly string[] | undefined): { social: boolean; fineGrained: boolean } {
  if (answers.authOptions) {
    if (answers.authOptions.includes("none") && answers.authOptions.length > 1) {
      throw new UsageError("--auth-options none cannot be combined with other options");
    }
    return { social: answers.authOptions.includes("social"), fineGrained: answers.authOptions.includes("fine-grained") };
  }
  return {
    social: Boolean(listed?.includes("social-auth")) || baseAuth.social === true,
    fineGrained: Boolean(listed?.includes("fine-grained-auth")) || baseAuth.fineGrained === true,
  };
}

/**
 * Splits deployment targets by what they host: vercel and netlify a frontend,
 * railway and render a server backend, docker every side the project has. A
 * target whose side is missing goes to the other side, where the validator
 * names what it needs ("vercel requires a frontend project").
 */
function placeDeployment(targets: string[] | undefined, backend: Raw | undefined, frontend: Raw | undefined): void {
  if (!targets) return;
  const server = backend?.architecture === "server" ? backend : undefined;
  const hostsBackend = targets.find((target) => target === "railway" || target === "render");
  if (backend && !server && hostsBackend) {
    throw new UsageError(`--deploy ${hostsBackend} hosts a server backend; a serverless backend deploys with its platform. Remove ${hostsBackend}.`);
  }
  if (server && !frontend && targets.includes("railway") && (server.stack === "django" || server.stack === "gin")) {
    const name = server.stack === "django" ? "Django" : "Gin";
    throw new UsageError(
      `--deploy railway needs Node beside a ${name} backend: Praxis writes the Railway project as code (.railway/railway.ts, run by the railway npm package), and a ${name} backend on its own has no package.json. Choose --deploy render or docker, or --type fullstack.`,
    );
  }
  const front: string[] = [];
  const back: string[] = [];
  for (const target of targets) {
    if (target === "docker") {
      if (frontend) front.push(target);
      if (server) back.push(target);
      if (!frontend && !server) throw new UsageError("--deploy docker needs a frontend or a server backend");
      continue;
    }
    const frontendTarget = target === "vercel" || target === "netlify";
    if (frontendTarget ? Boolean(frontend) || !server : !server) front.push(target);
    else back.push(target);
  }
  // Only a frontend target can be left without a side here: a serverless backend on its own.
  if (frontend) frontend.deployment = front;
  else if (front.length) throw new UsageError(`${front[0]} requires a frontend project`);
  if (server) server.deployment = back;
}

/** --framework on a backend project, --stack on a serverless one and similar are mistakes; say so. */
function assertAnswersApply(answers: AnswerFlags, kind: ProjectKind): void {
  const architecture = answers.architecture
    ?? (answers.stack || answers.backend || answers.type === "pro" ? "server" : undefined)
    ?? (answers.platform || answers.environments ? "serverless" : undefined);
  for (const [key, value] of Object.entries(answers) as Array<[AnswerKey, unknown]>) {
    if (value === undefined) continue;
    const question = questionFor(key);
    // --language on a backend-only project: the backend is TypeScript (or Python or Go) anyway.
    if (key === "language" && kind === "backend") continue;
    if (!question.appliesTo.includes(kind)) {
      throw new UsageError(
        `${question.flag} applies to ${question.appliesTo.join(", ")} projects, and this project is ${kind}. Remove ${question.flag} or pass --type ${question.appliesTo[0]}.`,
      );
    }
    if (question.architectures && architecture && !question.architectures.includes(architecture as never)) {
      throw new UsageError(
        `${question.flag} applies to ${question.architectures.join(", ")} backends, and this one is ${architecture}. Remove ${question.flag}.`,
      );
    }
  }
  if ((answers.stack || answers.backend) && answers.platform) {
    throw new UsageError("--stack chooses a server backend and --platform a serverless one: pass one of them.");
  }
  if (answers.deploy && answers.deploy.includes("none") && answers.deploy.length > 1) {
    throw new UsageError("--deploy none cannot be combined with other targets");
  }
}
