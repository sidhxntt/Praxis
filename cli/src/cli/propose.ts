import { AUTH_CAPABILITIES, Capability, CAPABILITIES, resolveCapabilities, serverlessRefusal, ServerlessPlatform } from "../config/capabilities";
import { suggestProjectName } from "../config/name";
import { asConfigV4 } from "../config/resolver";
import { PraxisConfig, validateConfig } from "../config/schema";
import { NotAvailableYetError } from "../config/transition";
import { DeploymentTargetV4, parseConfigV4, PraxisConfigV4, SCHEMA_VERSION_4, ServerStack, Shape } from "../config/v4";
import { UI_STYLES, UiStyleId } from "../ui/catalog";
import { recommendedCapabilities } from "./answers";
import { CAPABILITY_DETAILS } from "./catalog";

/**
 * Proposes a configuration from a plain-language description, for people who
 * do not want to choose between Express and Convex or Clerk and platform auth.
 * The rules are deterministic keyword rules: no network, no model, the same
 * description always gives the same proposal. Every choice comes with a
 * one-line reason, and anything not mentioned takes a safe default that says
 * so. The proposal is a starting point to confirm, not a decision.
 */

export interface Explanation {
  /** Where the choice lands in praxis.config.json. */
  field: string;
  value: unknown;
  why: string;
}

export interface Proposal {
  /** A valid schema version 4 configuration (praxis.config.json without provenance). */
  config: PraxisConfigV4;
  explanations: Explanation[];
  /** Things the description asked for that Praxis cannot do, or assumptions worth confirming. */
  notes: string[];
  summary: string;
}

class Text {
  private readonly text: string;
  constructor(description: string) {
    this.text = ` ${description.toLowerCase().replace(/[^a-z0-9+#.\s/-]/g, " ").replace(/\s+/g, " ")} `;
  }

  private find(term: string): RegExpExecArray[] {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
    const pattern = new RegExp(`(?<=[\\s/(])${escaped}(?=[\\s/.,)!?:;-])`, "g");
    const matches: RegExpExecArray[] = [];
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(this.text))) matches.push(match);
    return matches;
  }

  private negated(match: RegExpExecArray): boolean {
    const before = this.text.slice(Math.max(0, match.index - 32), match.index);
    return /\b(no|without|not|never|don'?t need|dont need|doesn'?t need|skip|avoid|instead of)\s+(\w+\s+){0,2}$/.test(before);
  }

  /** The first term mentioned positively, if any. */
  wants(...terms: string[]): string | undefined {
    for (const term of terms) {
      if (this.find(term).some((match) => !this.negated(match))) return term;
    }
    return undefined;
  }

  /** The first term mentioned after "no", "without" and similar. */
  rejects(...terms: string[]): string | undefined {
    for (const term of terms) {
      if (this.find(term).some((match) => this.negated(match))) return term;
    }
    return undefined;
  }

  /** Every term mentioned positively. */
  allWanted(...terms: string[]): string[] {
    return terms.filter((term) => this.wants(term) === term);
  }

  words(): string[] {
    return this.text.trim().split(" ").filter(Boolean);
  }
}

/** The name used when the description gives none: the placeholder the CLI's help and builder use. */
export const DEFAULT_PROJECT_NAME = "my-app";

const STOP_WORDS = new Set([
  "a", "an", "the", "for", "with", "and", "or", "to", "of", "my", "our", "i", "we", "want", "need",
  "build", "make", "create", "simple", "small", "new", "that", "where", "which", "who", "can", "people",
  "users", "app", "application", "site", "website", "web", "page", "using", "in", "on", "is", "it",
  "be", "lets", "let", "should", "some", "their", "them", "like", "would", "please", "just", "also",
  "this", "your", "his", "her", "its", "all", "any", "only", "very", "no", "not", "by", "at", "as",
  "so", "via", "from", "into", "onto", "one", "basic", "quick", "modern", "cool", "nice", "fun", "great",
  "good", "awesome", "beautiful", "fast", "free", "tiny", "little", "first", "personal", "real",
]);

/**
 * Words that say what kind of thing it is, what it is built with or where it
 * runs. They are never a name: "a Next.js frontend deployed on Netlify, pnpm"
 * has no name in it.
 */
const FILLER_WORDS = new Set([
  "blog", "store", "shop", "portfolio", "api", "apis", "dashboard", "landing", "backend", "frontend", "fullstack",
  "front", "back", "end", "production", "minimal", "rest", "restful", "internal", "online", "service", "platform",
  "tool", "about", "without", "full", "stack", "static", "server", "mobile", "project", "starter", "template",
  "go", "golang", "gin", "django", "python", "kubernetes", "k8s", "terraform", "aws", "gcp", "azure",
  "next", "nextjs", "js", "vite", "vue", "vuejs", "astro", "angular", "react", "reactjs", "express", "expressjs",
  "node", "nodejs", "typescript", "javascript", "tailwind", "shadcn", "svelte", "sveltekit", "nuxt", "remix",
  "postgres", "postgresql", "mongodb", "mongo", "redis", "memcached", "clerk", "supabase", "graphql",
  "docker", "container", "vercel", "netlify", "railway", "render", "pnpm", "yarn", "bun", "npm", "serverless", "convex",
  "deploy", "deployed", "deploying", "deployment", "hosted", "hosting", "host", "built", "made", "running", "runs",
  "database", "db", "auth", "login", "data", "customers", "clients", "users", "pay", "get", "emails",
  "team", "startup",
]);

/** Words that end a name: "called Moonlight with a login" is Moonlight. */
const CONNECTORS = new Set([
  "with", "using", "on", "for", "that", "which", "where", "who", "and", "or", "but", "so", "to", "in", "into",
  "a", "an", "by", "via", "deployed", "hosted", "built", "written", "made", "running", "plus",
]);

const meaningful = (word: string) => Boolean(word) && !STOP_WORDS.has(word) && !FILLER_WORDS.has(word);

/** The slug for a name the description gives, or undefined when nothing usable is left. */
function slug(raw: string): string | undefined {
  return /[a-z0-9]/i.test(raw) ? suggestProjectName(raw) : undefined;
}

interface NameChoice {
  value: string;
  why: string;
}

/**
 * The project name, only when the description gives one: a quoted name,
 * "called X" or "named X", "X app", or what it is for ("a booking site for my
 * yoga studio" -> yoga-studio). Anything else gets my-app, never a name built
 * from the words around it.
 */
function nameFrom(description: string, text: Text): NameChoice {
  const rename = "rename it with --name or the positional name";
  const quoted = /(?:^|[\s(:,])["“'‘]([A-Za-z0-9][^"“”'‘’\n]{1,40}?)["”'’](?=$|[\s,.;:!?)])/.exec(description);
  const fromQuote = quoted ? slug(quoted[1]) : undefined;
  if (quoted && fromQuote) return { value: fromQuote, why: `The description gives the name "${quoted[1]}"; ${rename}.` };

  const called = /\b(?:called|named|titled)\s+(?!after\b)(?:the\s+)?([A-Za-z0-9][\w.-]*(?:\s+[A-Za-z0-9][\w.-]*){0,2})/i.exec(description);
  if (called) {
    const parts: string[] = [];
    for (const word of called[1].split(/\s+/)) {
      if (parts.length > 0 && CONNECTORS.has(word.toLowerCase())) break;
      parts.push(word.replace(/\.+$/, ""));
    }
    const value = slug(parts.join(" "));
    if (value) return { value, why: `The description calls it "${parts.join(" ")}"; ${rename}.` };
  }

  const words = text.words().map((word) => word.replace(/[^a-z0-9]/g, ""));
  const appAt = words.findIndex((word, index) => (word === "app" || word === "application") && index > 0 && meaningful(words[index - 1]));
  if (appAt > 0) {
    const core: string[] = [];
    for (let index = appAt - 1; index >= 0 && core.length < 2 && meaningful(words[index]); index--) core.unshift(words[index]);
    return { value: suggestProjectName(core.join("-")), why: `"${core.join(" ")} ${words[appAt]}" names it; ${rename}.` };
  }

  const forAt = words.findIndex((word, index) => word === "for" && ["my", "our"].includes(words[index + 1]));
  if (forAt >= 0) {
    const clause: string[] = [];
    for (const word of words.slice(forAt + 2)) {
      if (CONNECTORS.has(word)) break;
      clause.push(word);
    }
    const core = clause.filter(meaningful).slice(-2);
    const kind = words.find((word) => ["blog", "store", "shop", "api", "dashboard", "portfolio"].includes(word));
    if (core.length === 1 && kind) core.push(kind);
    if (core.length > 0) {
      return { value: suggestProjectName(core.join("-")), why: `Taken from "for ${words[forAt + 1]} ${clause.join(" ")}" in the description; ${rename}.` };
    }
  }

  return { value: DEFAULT_PROJECT_NAME, why: `The description gives no name, so the placeholder ${DEFAULT_PROJECT_NAME}; ${rename}.` };
}

/** Things people ask for that Praxis does not generate; said plainly instead of guessed at. */
const NOT_GENERATED: Array<[string[], string]> = [
  [["payments", "pay", "stripe", "checkout", "subscriptions", "billing"], "Praxis does not generate payments; add a provider such as Stripe to the API afterwards."],
  [["mobile app", "ios", "android", "react native", "flutter"], "Praxis generates web projects, not mobile apps."],
  [["svelte", "sveltekit", "solid", "nuxt", "remix"], "That framework is not offered; the frameworks are Next.js, Vite (React), Vue, Astro and Angular."],
  [["php", "laravel", "ruby", "rails", "java", "spring", "dotnet", ".net", "rust"], "That backend language is not offered; server backends are TypeScript + Express, Python + Django and Go + Gin, and serverless backends Convex and Supabase."],
  [["mysql", "sqlite", "dynamodb", "firebase", "firestore"], "That database is not offered; PostgreSQL is the server database (Supabase is PostgreSQL too), and Convex the document-style serverless option."],
  [["graphql"], "The API is REST; GraphQL is not generated."],
  [["wordpress", "shopify", "cms"], "Praxis does not set up a CMS; content lives in the code or your own database."],
];

const STYLE_KEYWORDS: Record<UiStyleId, string[]> = {
  alpina: ["travel", "train", "tour", "trip", "journey", "railway trip"],
  apogee: ["newsletter", "astronomy", "space", "night sky", "stars", "science"],
  commons: ["park", "parks", "city guide", "guide", "community", "local", "neighborhood"],
  farsight: ["magazine", "editorial", "journal", "places", "geography"],
  furrow: ["farm", "farming", "agriculture", "agritech", "growers", "crops", "sensors"],
  hana: ["speaker", "coach", "consultant", "advisor", "personal site", "personal brand", "therapist"],
  juno: ["designer", "portfolio", "illustrator", "notebook", "creative"],
  leo: ["photographer", "photography", "photo", "film photographer"],
  limelight: ["agency", "brand studio", "branding", "marketing agency"],
  nocturne: ["streaming", "film", "movies", "video", "cinema", "tv"],
  ora: ["receptionist", "voice", "call", "assistant", "chatbot"],
  quanta: ["ai", "model", "developer", "developers", "api", "llm", "machine learning", "devtool"],
  ritaglio: ["animation", "studio", "stop-motion", "paper"],
  sayso: ["gadget", "device", "hardware", "toy", "product launch"],
  slate: ["architecture", "architect", "interior", "real estate", "house"],
  solene: ["spa", "hotel", "wellness", "retreat", "bath", "yoga", "hospitality", "resort"],
  sora: ["finance", "fintech", "payments", "card", "bank", "money", "wallet", "crypto"],
  vesper: ["productivity", "habit", "calendar", "personal system", "planner", "dashboard"],
};

/** The hero whose keywords the description mentions most; ties go to the catalog order. */
function pickHero(text: Text): { style: UiStyleId; term: string } | undefined {
  let best: { style: UiStyleId; term: string; score: number } | undefined;
  for (const style of UI_STYLES) {
    const matched = text.allWanted(...STYLE_KEYWORDS[style.id]);
    if (matched.length > 0 && (!best || matched.length > best.score)) {
      best = { style: style.id, term: matched[0], score: matched.length };
    }
  }
  return best && { style: best.style, term: best.term };
}

const CAPABILITY_KEYWORDS: Array<[Capability, string[]]> = [
  ["jwt-auth", ["login", "log in", "sign in", "sign up", "signup", "accounts", "users", "authentication", "auth", "jwt"]],
  ["social-auth", ["google login", "sign in with google", "github login", "social login", "oauth", "social auth"]],
  ["fine-grained-auth", ["roles", "permissions", "rbac", "admin and", "access control", "multi-tenant", "tenants"]],
  ["redis-cache", ["cache", "caching", "redis"]],
  ["background-jobs", ["background jobs", "background job", "queue", "queues", "workers", "async processing", "celery"]],
  ["scheduled-jobs", ["scheduled", "cron", "every night", "nightly", "daily report", "recurring"]],
  ["email-tasks", ["email", "emails", "newsletter", "notifications by email"]],
  ["object-storage", ["upload", "uploads", "files", "images", "photos", "s3", "storage", "attachments", "documents"]],
  ["search", ["search", "full-text", "elasticsearch"]],
  ["realtime", ["realtime", "real-time", "live updates", "chat", "websocket", "websockets", "notifications"]],
  ["kafka", ["kafka", "event streaming", "event-driven", "events stream", "streams of events"]],
  ["feature-flags", ["feature flags", "feature flag", "feature toggles", "a/b test", "gradual rollout"]],
  ["seed-data", ["seed data", "sample data", "demo data", "fixtures"]],
  ["sentry", ["sentry", "error tracking", "crash reports", "error monitoring"]],
  ["prometheus", ["metrics", "prometheus", "grafana"]],
  ["opentelemetry", ["tracing", "traces", "opentelemetry", "otel"]],
  ["elk", ["logs", "log aggregation", "kibana", "elk"]],
  ["synthetic-monitoring", ["uptime", "status page", "synthetic"]],
  ["load-testing", ["load test", "load testing", "stress test", "k6", "locust"]],
  ["compliance-audit", ["audit", "audit log", "compliance", "gdpr", "hipaa", "soc 2", "soc2", "pci"]],
  ["nginx", ["nginx", "reverse proxy"]],
  ["kubernetes", ["kubernetes", "k8s", "helm", "cluster"]],
  ["autoscaling", ["autoscaling", "autoscale", "auto-scale", "traffic spikes", "spiky traffic"]],
  ["high-availability", ["high availability", "highly available", "no downtime", "zero downtime", "always on", "99.9"]],
  ["disaster-recovery", ["disaster recovery", "multi-region", "second region", "backups in another region"]],
  ["cloud-secrets", ["secrets manager", "vault", "cloud secrets", "key vault"]],
  ["terraform", ["terraform", "infrastructure as code", "managed cloud"]],
];


/** Words that ask for a serverless backend without naming the platform. */
const SERVERLESS_WORDS = [
  "serverless", "no servers", "no server to run", "without servers", "backend as a service", "baas",
  "managed backend", "realtime database", "real-time database", "reactive database",
];

const STACK_LABELS: Readonly<Record<ServerStack, string>> = {
  express: "TypeScript + Express",
  django: "Python + Django",
  gin: "Go + Gin",
};

const PLATFORM_LABELS: Readonly<Record<ServerlessPlatform, string>> = { convex: "Convex", supabase: "Supabase" };

export function proposeConfig(description: string, options: { name?: string } = {}): Proposal {
  const text = new Text(description);
  const explanations: Explanation[] = [];
  const notes: string[] = [];
  const explain = (field: string, value: unknown, why: string) => explanations.push({ field, value, why });
  const note = (message: string) => {
    if (!notes.includes(message)) notes.push(message);
  };

  const chosenName = options.name === undefined ? nameFrom(description, text) : { value: options.name, why: "The name you gave." };
  const name = chosenName.value;
  explain("name", name, chosenName.why);

  // What it is ------------------------------------------------------------
  const frontendSignal = text.wants(
    "landing page", "website", "web site", "marketing site", "portfolio", "blog", "frontend", "front-end",
    "ui", "dashboard", "web app", "webapp", "online store", "web store", "a store", "the store", "my store",
    "our store", "shop", "storefront", "docs site", "documentation site", "homepage", "home page", "spa", "single page",
  );
  const noFrontend = text.rejects("frontend", "front-end", "ui", "website", "web app");
  // Words that mean a frontend and nothing more, unless something else asks for a server.
  const frontendOnly = text.wants(
    "frontend", "front-end", "front end", "static site", "static website", "landing page", "website", "web site",
    "marketing site", "portfolio", "blog", "brochure", "docs site", "documentation site", "homepage", "home page", "site",
  );
  const noBackend = text.rejects("backend", "back-end", "api", "server");
  const frontendFramework = text.wants("next.js", "nextjs", "vite", "vue", "astro", "angular", "react");
  const frontendHost = text.wants("vercel", "netlify");
  // "Deploy to our own server" is about hosting, not about writing a server.
  const hostingServer = text.wants("own server", "on a server", "to a server", "onto a server", "on our server", "on my server");
  const serverStackWord = text.wants("express", "express.js", "django", "python", "golang", "go gin", "gin framework", "go backend", "go api", "go service", "written in go", "in go");
  const platformWord = text.wants("convex", "supabase");
  const serverlessWord = text.wants(...SERVERLESS_WORDS);
  const backendSignal =
    text.wants(
      "api", "apis", "rest api", "restful", "graphql api", "backend", "back-end", "back end",
      "microservice", "webhook", "webhooks", "bot", "endpoint", "endpoints",
    ) ?? serverStackWord ?? (hostingServer ? undefined : text.wants("server"));
  // A database, sign-in or a cache needs a backend behind the screens.
  const dataSignal = text.wants(
    "users", "accounts", "login", "log in", "sign in", "sign up", "signup", "members", "customers", "orders",
    "save", "store data", "database", "data", "bookings", "booking", "profiles", "posts", "comments",
    "inventory", "payments", "checkout", "subscriptions", "admin", "postgres", "postgresql", "mongodb", "mongo",
    "auth", "authentication", "password", "clerk", "redis", "memcached", "cache", "caching", "convex", "supabase", ...SERVERLESS_WORDS,
  );
  const fullstackSignal = text.wants("fullstack", "full-stack", "full stack");
  const screens = noFrontend ? undefined : frontendOnly ?? frontendSignal ?? frontendFramework;
  const hostName = frontendHost === "vercel" ? "Vercel" : "Netlify";

  let shape: Shape;
  if (fullstackSignal) {
    shape = "fullstack";
    explain("shape", shape, `"${fullstackSignal}" was asked for: a web frontend and a backend in one repository.`);
  } else if (noBackend && !noFrontend) {
    shape = "frontend";
    explain("shape", shape, `The description says no ${noBackend}, so a frontend on its own.`);
  } else if (noFrontend || (backendSignal && !screens)) {
    shape = "backend";
    explain("shape", shape, `"${backendSignal ?? `no ${noFrontend}`}" describes a backend with no screens of its own.`);
  } else if (screens && backendSignal) {
    shape = "fullstack";
    explain("shape", shape, `"${screens}" and "${backendSignal}" ask for screens and a backend, so it gets a web frontend and a backend in one repository.`);
  } else if (screens && dataSignal) {
    shape = "fullstack";
    explain("shape", shape, `"${dataSignal}" needs a backend behind the "${screens}" screens, so it gets a web frontend and a backend.`);
  } else if (frontendOnly) {
    shape = "frontend";
    explain("shape", shape, `"${frontendOnly}" asks for a frontend, and nothing in the description needs a backend or database of its own.`);
  } else if (frontendFramework && frontendHost) {
    shape = "frontend";
    explain("shape", shape, `${frontendFramework} on ${hostName} is a frontend: ${hostName} hosts frontends, and nothing in the description needs a backend or database.`);
  } else if (dataSignal) {
    shape = "fullstack";
    explain("shape", shape, `"${dataSignal}" means the app keeps data, so it needs a backend; nothing said it has no screens, so it also gets a web frontend.`);
  } else if (screens) {
    shape = "fullstack";
    explain(
      "shape",
      shape,
      `"${screens}" asks for screens, but nothing said whether they need a backend, so it gets both, the most flexible start; say "frontend", or name Vercel or Netlify, for a frontend alone.`,
    );
  } else {
    shape = "fullstack";
    explain(
      "shape",
      shape,
      `Nothing in the description says whether it has screens, a backend or both, so it gets both, the most flexible start; say "frontend" or "API" to narrow it.`,
    );
  }

  for (const [terms, message] of NOT_GENERATED) {
    if (text.wants(...terms)) note(message);
  }

  // Frontend ----------------------------------------------------------------
  const javascript = (text.wants("javascript", "plain js", "vanilla js") && !text.wants("typescript")) || text.rejects("typescript");
  let frontend: Record<string, unknown> | undefined;
  let framework: string | undefined;
  if (shape !== "backend") {
    let why: string;
    const named = text.wants("next.js", "nextjs", "next", "vite", "vue", "astro", "angular", "react");
    if (named) {
      framework = { "next.js": "next", nextjs: "next", react: "vite" }[named] ?? named;
      why = named === "react" ? "React was named; Vite is the plain React single-page setup." : `${named} was named.`;
    } else if (text.wants("blog", "docs site", "documentation site", "documentation", "content site", "articles")) {
      framework = "astro";
      why = "Content-first sites such as blogs and docs load fastest with Astro, which ships little JavaScript.";
    } else if (text.wants("dashboard", "internal tool", "admin panel", "spa", "single page")) {
      framework = "vite";
      why = "An app that lives behind a login suits a single-page React app; Vite builds it fastest.";
    } else {
      framework = "next";
      why = "Next.js is the most widely used React framework and supports the landing-page heroes.";
    }
    explain("frontend.framework", framework, why);
    let language: "typescript" | "javascript" = javascript ? "javascript" : "typescript";
    if (framework === "angular" && language === "javascript") {
      language = "typescript";
      note("Angular is TypeScript only, so the frontend is TypeScript even though JavaScript was mentioned.");
    }
    explain(
      "frontend.language",
      language,
      language === "javascript" ? "JavaScript was asked for." : "TypeScript catches mistakes before the code runs, which also helps an AI agent change it safely.",
    );

    let ui: Record<string, unknown> = { mode: "starter" };
    const wantsLanding = text.wants("landing page", "marketing site", "marketing", "portfolio", "homepage", "home page", "launch", "startup", "product page", "brand");
    const hero = wantsLanding ? pickHero(text) : undefined;
    if (hero && (framework === "next" || framework === "vite")) {
      ui = { mode: "template", style: hero.style };
      const label = UI_STYLES.find((style) => style.id === hero.style)!.label;
      explain("frontend.ui", ui, `A landing page about "${hero.term}" fits the ${label} hero; preview the others with the interactive builder or list them with praxiflow options.`);
    } else if (wantsLanding && (framework === "next" || framework === "vite")) {
      explain("frontend.ui", ui, "A plain starter page; nothing in the description matched one hero over another. Pick one with --ui <style> (praxiflow options lists them).");
    } else if (wantsLanding) {
      explain("frontend.ui", ui, `The landing-page heroes are React components for next or vite, so ${framework} gets the plain starter.`);
    } else {
      explain("frontend.ui", ui, "A plain Tailwind + shadcn starter to build your own screens on.");
    }
    explain("frontend.styling", "tailwind-shadcn", "Tailwind with shadcn/ui components is the one styling Praxis ships.");
    frontend = { framework, language, styling: "tailwind-shadcn", ui, deployment: [] };
  } else if (javascript) {
    note("Server backends are TypeScript, Python or Go, so JavaScript was not used; it applies to frontends only.");
  }

  // Backend -----------------------------------------------------------------
  let backend: Record<string, unknown> | undefined;
  let stack: ServerStack | undefined;
  let platform: ServerlessPlatform | undefined;
  if (shape !== "frontend") {
    const mongo = text.wants("mongodb", "mongo", "document database", "flexible schema", "unstructured", "json documents");
    const goTerms = ["golang", "go gin", "gin framework", "go backend", "go api", "go service", "written in go", "in go"];
    const namedStack: ServerStack | undefined = !serverStackWord
      ? undefined
      : goTerms.includes(serverStackWord) ? "gin" : serverStackWord === "django" || serverStackWord === "python" ? "django" : "express";
    if (platformWord && !namedStack) {
      platform = platformWord as ServerlessPlatform;
      explain("backend.architecture", "serverless", `${PLATFORM_LABELS[platform]} was named: a managed serverless backend, with nothing of your own to run.`);
      explain("backend.platform", platform, `${PLATFORM_LABELS[platform]} was named.`);
    } else if ((serverlessWord || (mongo && !namedStack)) && !namedStack) {
      const sql = text.wants("postgres", "postgresql", "sql", "row level security", "rls", "relational");
      platform = sql ? "supabase" : "convex";
      explain("backend.architecture", "serverless", mongo && !serverlessWord
        ? `"${mongo}" asks for document-style data: MongoDB is not offered, and Convex, a serverless backend with its own document database, is the document-style option.`
        : `"${serverlessWord}" asks for a backend you do not run yourself.`);
      explain("backend.platform", platform, platform === "supabase"
        ? `"${sql}" points at PostgreSQL: Supabase is PostgreSQL with row level security, Edge Functions and Auth.`
        : "Convex: a reactive TypeScript backend with its own document database, functions and scheduler; say Supabase for PostgreSQL.");
    } else {
      stack = namedStack ?? "express";
      explain("backend.architecture", "server", namedStack
        ? `"${serverStackWord}" names a server stack: an API you run, with PostgreSQL and Docker Compose.`
        : "A server backend you run, with PostgreSQL and Docker Compose; say serverless, Convex or Supabase for a managed platform.");
      explain("backend.stack", stack, namedStack
        ? `${STACK_LABELS[stack]}: "${serverStackWord}" was named.`
        : `${STACK_LABELS.express} is the reference layout every Praxis stack mirrors; name Django or Go for those.`);
      if (mongo) {
        explain("backend.database", "postgres", `"${mongo}" asks for a document database; MongoDB is no longer offered, so the server backend uses PostgreSQL (JSONB columns hold documents). The serverless Convex backend is the document-style option.`);
      } else {
        explain("backend.database", "postgres", "PostgreSQL is the only server database: migrations, locks, idempotency and readiness checks build on it.");
      }
    }
    if (platformWord && namedStack) {
      note(`${PLATFORM_LABELS[platformWord as ServerlessPlatform]} is a serverless platform, and ${STACK_LABELS[namedStack]} was also named, so this proposal is the ${STACK_LABELS[namedStack]} server backend${platformWord === "supabase" ? " with Supabase Auth" : ""}.`);
    }
    if (text.wants("memcached")) note("Memcached is no longer offered in Praxis 2.0; the redis-cache capability covers caching on server backends.");

    // Authentication
    const accounts = text.wants("login", "log in", "sign in", "sign up", "signup", "accounts", "users", "members", "profiles", "customers", "authentication", "auth", "password");
    const noAccounts = text.rejects("login", "log in", "accounts", "sign in", "auth", "authentication") ?? text.wants("public", "anonymous");
    const social = text.wants("google login", "sign in with google", "github login", "social login", "oauth", "social auth", "sign in with github");
    const roles = text.wants("roles", "permissions", "rbac", "access control", "multi-tenant", "tenants");
    const clerk = text.wants("clerk");
    let auth: Record<string, unknown>;
    if (stack) {
      let provider: string;
      if (clerk) {
        provider = "clerk";
        explain("backend.auth", "clerk", "Clerk was named; you will need a Clerk account.");
      } else if (platformWord === "supabase") {
        provider = "supabase";
        explain("backend.auth", "supabase", "Supabase was named alongside a server stack: Supabase Auth signs people in, and the API checks its tokens.");
      } else if (noAccounts && !roles) {
        provider = "none";
        explain("backend.auth", "none", noAccounts === "public" || noAccounts === "anonymous" ? `"${noAccounts}": no sign-in.` : `The description says no ${noAccounts}, so no sign-in.`);
      } else if (accounts || roles || social) {
        provider = "jwt";
        explain("backend.auth", "jwt", `"${accounts ?? roles ?? social}" needs sign-in: the API's own accounts with JWT tokens, in your database, with no third-party service to sign up for.`);
      } else {
        provider = "none";
        explain("backend.auth", "none", "Nothing in the description needs sign-in; add it later with praxiflow add auth.jwt.");
      }
      const socialOn = Boolean(social) && (provider === "jwt" || provider === "none");
      const fineGrained = Boolean(roles) && provider === "jwt";
      if (social && !socialOn) note(`${provider === "clerk" ? "Clerk" : "Supabase Auth"} includes social sign-in, so it is set up there rather than in the API.`);
      if (roles && provider !== "jwt") note("Fine-grained permissions build on the built-in JWT accounts, so they were left out with this sign-in provider.");
      if (socialOn) explain("backend.auth.social", true, `"${social}": Google, GitHub and other OAuth providers (capability social-auth).`);
      if (fineGrained) explain("backend.auth.fineGrained", true, `"${roles}": roles and per-object permissions (capability fine-grained-auth).`);
      auth = { provider, social: socialOn, fineGrained };
    } else {
      const provider = clerk ? "clerk" : "platform";
      explain("backend.auth", provider, clerk
        ? "Clerk was named; you will need a Clerk account."
        : `${PLATFORM_LABELS[platform!]} Auth: sign-in from the platform itself, with nothing extra to run.`);
      auth = { provider, social: Boolean(social), fineGrained: Boolean(roles) };
      if (social) explain("backend.auth.social", true, `"${social}": social sign-in in the platform's auth.`);
      if (roles) explain("backend.auth.fineGrained", true, `"${roles}": roles and permissions (${platform === "convex" ? "role checks in the Convex model helpers" : "RLS policies with role claims"}).`);
    }

    // Capabilities
    const minimal = text.wants("minimal", "bare", "barebones", "core only", "lean");
    const requested: Capability[] = [];
    if (stack) {
      if (minimal) {
        explain("backend.capabilities.requested", [], `"${minimal}": the production baseline only, with no extra capabilities.`);
      } else {
        requested.push(...recommendedCapabilities());
        explain("backend.capabilities.requested", recommendedCapabilities(), "The recommended set: Redis, background jobs, Sentry, Prometheus, OpenTelemetry and Nginx; say minimal for the baseline alone.");
      }
    }
    const cloudTerm = text.wants("aws", "amazon", "azure", "microsoft", "gcp", "google cloud");
    let kubernetes = false;
    let cloud: string | null = null;
    for (const [capability, terms] of CAPABILITY_KEYWORDS) {
      if ((AUTH_CAPABILITIES as readonly string[]).includes(capability)) continue;
      const rejected = text.rejects(...terms);
      if (rejected) {
        if (requested.includes(capability)) {
          requested.splice(requested.indexOf(capability), 1);
          explain("backend.capabilities.requested", `-${capability}`, `Left out: the description says no ${rejected}.`);
        }
        continue;
      }
      const term = text.wants(...terms) ?? (capability === "terraform" && cloudTerm && stack ? cloudTerm : undefined);
      if (!term) continue;
      if (platform) {
        const refusal = serverlessRefusal(capability, platform);
        if (refusal) {
          note(`"${term}" asks for ${capability}, which ${PLATFORM_LABELS[platform]} does not take: ${refusal}.`);
          continue;
        }
      }
      if (capability === "kubernetes") {
        if (!kubernetes) explain("backend.infrastructure.kubernetes", true, `"${term}": Kubernetes manifests beside Docker Compose.`);
        kubernetes = true;
        continue;
      }
      if (capability === "terraform") {
        cloud = cloudTerm === "azure" || cloudTerm === "microsoft" ? "azure" : cloudTerm === "gcp" || cloudTerm === "google cloud" ? "gcp" : "aws";
        explain("backend.infrastructure.terraform", cloud, cloudTerm ? `"${term}": Terraform for a managed cluster and database on ${cloud.toUpperCase()}.` : `"${term}": Terraform needs a cloud and none was named, so AWS; change it with --cloud azure or --cloud gcp.`);
        if (!cloudTerm) note("The cloud defaulted to AWS. Confirm it before creating the project.");
        continue;
      }
      if (requested.includes(capability)) continue;
      requested.push(capability);
      explain("backend.capabilities.requested", `+${capability}`, `"${term}": ${CAPABILITY_DETAILS[capability][1]}`);
    }
    if (stack && !minimal && (kubernetes || cloud)) {
      for (const capability of recommendedCapabilities(["kubernetes"])) {
        if (requested.includes(capability)) continue;
        requested.push(capability);
        explain("backend.capabilities.requested", `+${capability}`, `Recommended once the API runs on Kubernetes: ${CAPABILITY_DETAILS[capability][1]}`);
      }
    }

    if (stack) {
      // Something the chosen capabilities imply may need Terraform, which needs a cloud.
      const resolvedPreview = resolveCapabilities([...requested, ...(kubernetes ? ["kubernetes" as Capability] : []), ...(cloud ? ["terraform" as Capability] : [])]);
      if (resolvedPreview.includes("terraform") && !cloud) {
        cloud = cloudTerm === "azure" || cloudTerm === "microsoft" ? "azure" : cloudTerm === "gcp" || cloudTerm === "google cloud" ? "gcp" : "aws";
        explain("backend.infrastructure.terraform", cloud, `The chosen capabilities run on managed cloud infrastructure through Terraform, which needs a cloud${cloudTerm ? `; "${cloudTerm}" was named` : ", and none was named, so AWS"}.`);
        if (!cloudTerm) note("The cloud defaulted to AWS. Confirm it before creating the project.");
      }
      explain("backend.infrastructure", { kubernetes, terraform: cloud }, kubernetes || cloud
        ? "Docker Compose for local runs, plus the infrastructure above."
        : "Docker Compose, which every server backend has; say Kubernetes or Terraform for more.");
      backend = { architecture: "server", stack, database: "postgres", auth, capabilities: { requested }, infrastructure: { kubernetes, terraform: cloud }, deployment: [] };
    } else {
      explain("backend.capabilities.requested", requested, requested.length
        ? `What the description asks for that ${PLATFORM_LABELS[platform!]} takes; praxiflow options lists the capabilities each platform refuses, and why.`
        : `None: ${PLATFORM_LABELS[platform!]} manages caching, metrics and scaling itself; praxiflow options lists the capabilities that apply.`);
      const preview = text.wants("preview", "previews", "preview deployments", "branch previews", "pull request previews");
      const environments = preview ? ["dev", "prod", "preview"] : ["dev", "prod"];
      explain("backend.environments", environments, preview ? `"${preview}": per-branch preview deployments beside dev and prod.` : "A development and a production deployment of the platform; say previews for per-branch ones.");
      backend = { architecture: "serverless", platform, auth, capabilities: { requested }, environments };
    }
  }

  // A full-stack Django or Gin project is not composed in this build.
  if (frontend && stack && stack !== "express") {
    note(`Full-stack projects pair a frontend with Express, Convex or Supabase in this build, so this proposal is the ${STACK_LABELS[stack]} backend on its own; create the frontend as a separate project, or choose Express.`);
    shape = "backend";
    frontend = undefined;
    explain("shape", shape, `${STACK_LABELS[stack]} was named, and a full-stack project with it is not available yet in this build.`);
  }

  // Deployment --------------------------------------------------------------
  const targets: Array<[DeploymentTargetV4, string[]]> = [
    ["vercel", ["vercel"]],
    ["netlify", ["netlify"]],
    ["railway", ["railway"]],
    ["render", ["render.com", "render"]],
    ["docker", ["docker", "container", "containers", "self-host", "self host", "own server", "vps"]],
  ];
  const backendDeploy: string[] = [];
  const frontendDeploy: string[] = [];
  for (const [target, terms] of targets) {
    const term = text.wants(...terms);
    if (!term) continue;
    const label = { vercel: "Vercel", netlify: "Netlify", railway: "Railway", render: "Render", docker: "Docker" }[target];
    if (target === "vercel" || target === "netlify") {
      if (frontend) frontendDeploy.push(target);
      else note(`${label} hosts frontends, and this project has none, so ${label} was left out.`);
      continue;
    }
    if (target === "railway" || target === "render") {
      if (stack === "express") backendDeploy.push(target);
      else if (stack) note(`${label} for Django and Gin arrives with the restructured stacks; the project already ships Docker Compose and a Dockerfile.`);
      else if (platform) note(`A ${PLATFORM_LABELS[platform]} backend deploys with its platform, so ${label} was left out.`);
      else note(`${label} hosts backends, and this project has none, so ${label} was left out.`);
      continue;
    }
    // Docker: one image per side.
    if (stack === "express") backendDeploy.push("docker");
    else if (frontend && !platform) frontendDeploy.push("docker");
    else if (frontend && platform) note(`A Docker image of the frontend beside ${PLATFORM_LABELS[platform]} arrives later; deploy the frontend with Vercel or Netlify, and the backend with its platform.`);
    else if (stack) note("Django and Gin projects already ship Docker Compose and a Dockerfile, so the Docker target adds nothing.");
  }
  // In a full-stack server project, one Docker choice covers both sides (frontend.deployment carries it too).
  if (frontend && stack === "express" && backendDeploy.includes("docker")) frontendDeploy.push("docker");
  if (backend && backend.architecture === "server") {
    backend.deployment = backendDeploy;
    explain("backend.deployment", backendDeploy, backendDeploy.length ? `Deployment files for ${backendDeploy.join(", ")}, as named.` : "No deployment files until you choose a host; add them later with --deploy.");
  }
  if (frontend) {
    frontend.deployment = frontendDeploy;
    explain("frontend.deployment", frontendDeploy, frontendDeploy.length ? `Deployment files for ${frontendDeploy.join(", ")}, as named.` : "No deployment files until you choose a host; add them later with --deploy.");
  }

  // Package manager: for the Node parts (a frontend, Express, Convex or Supabase).
  const nodeParts = Boolean(frontend) || stack === "express" || Boolean(platform);
  const named = text.wants("pnpm", "yarn", "bun");
  let packageManager: string | undefined;
  if (nodeParts) {
    packageManager = named ?? "npm";
    explain("packageManager", packageManager, packageManager === "npm" ? "npm ships with Node.js, so there is nothing extra to install." : `${packageManager} was named.`);
  } else if (named) {
    note(`${named} was named, but a ${STACK_LABELS[stack!]} backend has no Node parts, so no package manager is set.`);
  }

  const input: Record<string, unknown> = {
    schemaVersion: SCHEMA_VERSION_4,
    name,
    shape,
    ...(backend ? { backend } : {}),
    ...(frontend ? { frontend } : {}),
    ...(packageManager ? { packageManager } : {}),
  };
  const config = composable(input, notes);
  return { config, explanations, notes, summary: summarize(config) };
}

/**
 * The proposal as this build composes it: a capability a platform cannot
 * take yet is dropped with a note, then the record is validated. Throws only
 * for a combination the rules above should never build.
 */
function composable(input: Record<string, unknown>, notes: string[]): PraxisConfigV4 {
  for (let attempt = 0; attempt < CAPABILITIES.length; attempt += 1) {
    try {
      const config = parseConfigV4(input);
      validateConfig(config);
      // Plain JSON: no undefined keys.
      return JSON.parse(JSON.stringify(config)) as PraxisConfigV4;
    } catch (error) {
      const module = error instanceof NotAvailableYetError ? error.module : undefined;
      const capability = module ? /^(?:pro\.)?capability\.([a-z-]+)$/.exec(module)?.[1] : undefined;
      const backend = input.backend as { capabilities: { requested: string[] } } | undefined;
      if (!capability || !backend?.capabilities.requested.includes(capability)) throw error;
      backend.capabilities.requested = backend.capabilities.requested.filter((item) => item !== capability);
      notes.push(`${capability} was left out: ${(error as Error).message}`);
    }
  }
  throw new Error("could not build a proposal this build composes");
}

/** One sentence: what the configuration builds. Takes a version 4 record or the engine view. */
export function summarize(input: PraxisConfigV4 | PraxisConfig): string {
  const config = asConfigV4(input);
  const parts: string[] = [];
  if (config.backend?.architecture === "server") {
    const backend = config.backend;
    const auth = backend.auth.provider === "none" ? undefined : backend.auth.provider === "jwt" ? "JWT accounts" : `${backend.auth.provider === "clerk" ? "Clerk" : "Supabase Auth"} sign-in`;
    const count = backend.capabilities.resolved.length;
    const details = [
      "PostgreSQL",
      auth,
      `${count} capabilit${count === 1 ? "y" : "ies"}`,
      backend.infrastructure.terraform ? `Terraform on ${backend.infrastructure.terraform.toUpperCase()}` : backend.infrastructure.kubernetes ? "Kubernetes" : undefined,
    ].filter(Boolean);
    parts.push(`a ${STACK_LABELS[backend.stack]} server backend (${details.join(", ")})`);
  } else if (config.backend?.architecture === "serverless") {
    const backend = config.backend;
    const count = backend.capabilities.resolved.length;
    parts.push(`a serverless ${PLATFORM_LABELS[backend.platform]} backend (${backend.auth.provider === "clerk" ? "Clerk" : `${PLATFORM_LABELS[backend.platform]} Auth`}, ${count} capabilit${count === 1 ? "y" : "ies"}, ${backend.environments.join(" + ")})`);
  }
  if (config.frontend) {
    const ui = config.frontend.ui.mode === "template" ? ` with the ${config.frontend.ui.style} hero` : "";
    const label = { next: "Next.js", vite: "Vite (React)", vue: "Vue", astro: "Astro", angular: "Angular" }[config.frontend.framework];
    const article = /^[AEIOU]/.test(label) ? "an" : "a";
    const language = config.frontend.language === "typescript" ? "TypeScript" : "JavaScript";
    parts.unshift(`${article} ${label} frontend${ui} in ${language}`);
  }
  return `${config.name}: ${parts.join(" and ")}.`;
}
