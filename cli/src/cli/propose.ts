import { LEGACY_SCHEMA_VERSION, PraxisConfig, validateConfig } from "../config/schema";
import { ProCapability, resolveProCapabilities } from "../config/pro";
import { suggestProjectName } from "../config/name";
import { UI_STYLES, UiStyleId } from "../ui/catalog";
import { recommendedCapabilities } from "./answers";
import { PRO_CAPABILITY_DETAILS } from "./catalog";

/**
 * Proposes a configuration from a plain-language description, for people who
 * do not want to choose between Redis and Memcached or Clerk and Supabase.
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
  config: PraxisConfig;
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
  "docker", "container", "vercel", "netlify", "railway", "render", "pnpm", "yarn", "bun", "npm",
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
  [["php", "laravel", "ruby", "rails", "java", "spring", "dotnet", ".net", "rust"], "That backend language is not offered; backends are Express (Flow) or Django and Go (Pro)."],
  [["mysql", "sqlite", "dynamodb", "firebase", "firestore"], "That database is not offered; PostgreSQL is the server database, and Convex the document-style serverless option."],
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

const CAPABILITY_KEYWORDS: Array<[ProCapability, string[]]> = [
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

export function proposeConfig(description: string, options: { name?: string } = {}): Proposal {
  const text = new Text(description);
  const explanations: Explanation[] = [];
  const notes: string[] = [];
  const explain = (field: string, value: unknown, why: string) => explanations.push({ field, value, why });

  const chosenName = options.name === undefined ? nameFrom(description, text) : { value: options.name, why: "The name you gave." };
  const name = chosenName.value;
  explain("name", name, chosenName.why);

  // Project type ------------------------------------------------------------
  // Words for something with screens. Pro reads these to tell a backend from a
  // request that also wants a frontend.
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
  const frontendFramework = text.wants("next.js", "nextjs", "vite", "vue", "astro", "angular", "react");
  const frontendHost = text.wants("vercel", "netlify");
  // "Deploy to our own server" is about hosting, not about writing a server.
  const hostingServer = text.wants("own server", "on a server", "to a server", "onto a server", "on our server", "on my server");
  const backendSignal =
    text.wants(
      "api", "apis", "rest api", "restful", "graphql api", "backend", "back-end", "back end", "express", "express.js",
      "microservice", "webhook", "webhooks", "bot", "endpoint", "endpoints",
    ) ?? (hostingServer ? undefined : text.wants("server"));
  // A database, sign-in or a cache needs a server behind the screens.
  const dataSignal = text.wants(
    "users", "accounts", "login", "log in", "sign in", "sign up", "signup", "members", "customers", "orders",
    "save", "store data", "database", "data", "bookings", "booking", "profiles", "posts", "comments",
    "inventory", "payments", "checkout", "subscriptions", "admin", "postgres", "postgresql", "mongodb", "mongo",
    "auth", "authentication", "password", "clerk", "supabase", "redis", "memcached", "cache", "caching",
  );
  const proStack = text.wants("django", "python", "golang", "go gin", "gin framework", "go backend", "go api", "go service", "written in go", "in go");
  const proSignal = proStack ?? text.wants(
    "kubernetes", "k8s", "terraform", "production-grade", "production grade", "production ready",
    "production-ready", "enterprise", "at scale", "millions of", "high traffic", "kafka", "microservice",
  );

  const fullstackSignal = text.wants("fullstack", "full-stack", "full stack");
  const screens = noFrontend ? undefined : frontendOnly ?? frontendSignal ?? frontendFramework;
  const hostName = frontendHost === "vercel" ? "Vercel" : "Netlify";
  let projectType: "fullstack" | "frontend" | "backend" | "pro-backend";
  if (fullstackSignal) {
    projectType = "fullstack";
    explain("projectType", projectType, `"${fullstackSignal}" was asked for: a web frontend and an API in one workspace.`);
  } else if (proSignal && (!frontendSignal || noFrontend)) {
    projectType = "pro-backend";
    explain("projectType", projectType, `"${proSignal}" asks for a production backend: Pro adds Docker Compose, CI, health checks and optional Kubernetes or Terraform.`);
  } else if (noFrontend || (backendSignal && !screens)) {
    projectType = "backend";
    explain("projectType", projectType, `"${backendSignal ?? `no ${noFrontend}`}" describes an API with no screens of its own.`);
  } else if (screens && backendSignal) {
    projectType = "fullstack";
    explain("projectType", projectType, `"${screens}" and "${backendSignal}" ask for screens and an API, so it gets a web frontend and an API in one workspace.`);
  } else if (screens && dataSignal) {
    projectType = "fullstack";
    explain("projectType", projectType, `"${dataSignal}" needs a server behind the "${screens}" screens, so it gets a web frontend and an API.`);
  } else if (frontendOnly) {
    projectType = "frontend";
    explain("projectType", projectType, `"${frontendOnly}" asks for a frontend, and nothing in the description needs a server or database of its own.`);
  } else if (frontendFramework && frontendHost) {
    projectType = "frontend";
    explain("projectType", projectType, `${frontendFramework} on ${hostName} is a frontend: ${hostName} hosts frontends, and nothing in the description needs a server or database.`);
  } else if (dataSignal) {
    projectType = "fullstack";
    explain("projectType", projectType, `"${dataSignal}" means the app keeps data, so it needs an API; nothing said it has no screens, so it also gets a web frontend.`);
  } else if (screens) {
    projectType = "fullstack";
    explain(
      "projectType",
      projectType,
      `"${screens}" asks for screens, but nothing said whether they need an API, so it gets both, the most flexible start; say "frontend", or name Vercel or Netlify, for a frontend alone.`,
    );
  } else {
    projectType = "fullstack";
    explain(
      "projectType",
      projectType,
      `Nothing in the description says whether it has screens, an API or both, so it gets both, the most flexible start; say "frontend" or "API" to narrow it.`,
    );
  }
  if (proSignal && projectType !== "pro-backend") {
    notes.push(`"${proSignal}" points at Praxis Pro, but Pro builds backends only and the description also wants a frontend. This proposal is a Flow ${projectType} project; create the Pro backend separately if you need it.`);
  }

  for (const [terms, note] of NOT_GENERATED) {
    if (text.wants(...terms) && !notes.includes(note)) notes.push(note);
  }

  if (projectType === "pro-backend") {
    return finishPro(text, name, proStack, explanations, notes, explain);
  }

  // Language ----------------------------------------------------------------
  const javascript = (text.wants("javascript", "plain js", "vanilla js") && !text.wants("typescript")) || text.rejects("typescript");
  let language: "typescript" | "javascript" = javascript ? "javascript" : "typescript";

  // Frontend ----------------------------------------------------------------
  let frontend: Record<string, unknown> | undefined;
  if (projectType !== "backend") {
    let framework: string;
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
    if (framework === "angular" && language === "javascript") {
      language = "typescript";
      notes.push("Angular is TypeScript only, so the language is TypeScript even though JavaScript was mentioned.");
    }
    explain("frontend.framework", framework, why);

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
    frontend = { framework, styling: "tailwind-shadcn", ui };
  }
  explain(
    "language",
    language,
    language === "javascript" ? "JavaScript was asked for." : "TypeScript catches mistakes before the code runs, which also helps an AI agent change it safely.",
  );

  // Backend -----------------------------------------------------------------
  let backend: Record<string, unknown> | undefined;
  if (projectType !== "frontend") {
    let database: string;
    const mongo = text.wants("mongodb", "mongo", "document database", "flexible schema", "unstructured", "json documents");
    const noDatabase = text.rejects("database", "db", "storage", "persistence") ?? text.wants("stateless", "proxy");
    // PostgreSQL is the only server database in Praxis 2.0 (F2).
    if (mongo) {
      database = "postgres";
      explain("backend.database", database, `"${mongo}" asks for a document database; MongoDB is no longer offered, so the server backend uses PostgreSQL (JSONB columns hold documents). The serverless Convex backend is the document-style option.`);
    } else if (noDatabase) {
      database = "postgres";
      explain("backend.database", database, `The description says no ${noDatabase === "stateless" || noDatabase === "proxy" ? `state ("${noDatabase}")` : noDatabase}, but every server backend includes PostgreSQL in Praxis 2.0; leave it unused if the API keeps no data.`);
    } else {
      database = "postgres";
      explain("backend.database", database, "PostgreSQL is the safe default for users, orders and anything with relations.");
    }

    let auth: string;
    const provider = text.wants("clerk", "supabase");
    const accounts = text.wants("login", "log in", "sign in", "sign up", "signup", "accounts", "users", "members", "profiles", "customers", "authentication", "auth", "password");
    const noAccounts = text.rejects("login", "log in", "accounts", "sign in", "auth", "authentication") ?? text.wants("public", "anonymous");
    if (provider) {
      auth = provider;
      explain("backend.auth", auth, `${provider === "clerk" ? "Clerk" : "Supabase Auth"} was named; you will need an account with them.`);
    } else if (noAccounts) {
      auth = "none";
      explain("backend.auth", auth, noAccounts === "public" || noAccounts === "anonymous" ? `"${noAccounts}": no sign-in.` : `The description says no ${noAccounts}, so no sign-in.`);
    } else if (accounts && database !== "none") {
      auth = "self-hosted";
      explain("backend.auth", auth, `"${accounts}" needs sign-in; self-hosted accounts live in your own database, with no third-party service to sign up for.`);
    } else if (accounts) {
      auth = "clerk";
      explain("backend.auth", auth, `"${accounts}" needs sign-in, and with no database the accounts are hosted by Clerk.`);
    } else {
      auth = "none";
      explain("backend.auth", auth, "Nothing in the description needs sign-in; add it later if it does.");
    }

    let cache: string;
    const memcached = text.wants("memcached");
    const redis = text.wants("redis", "cache", "caching", "high traffic", "leaderboard", "rate limit", "rate limiting");
    if (memcached) {
      cache = "redis";
      explain("backend.cache", cache, "Memcached was named; it is no longer offered in Praxis 2.0, and Redis (capability redis-cache) covers caching.");
    } else if (redis) {
      cache = "redis";
      explain("backend.cache", cache, `"${redis}" benefits from an in-memory cache; Redis is the common choice.`);
    } else {
      cache = "none";
      explain("backend.cache", cache, "No cache until the app needs one; it is one less service to run.");
    }
    backend = { framework: "express", database, auth, cache };
    explain("backend.framework", "express", "Express is the backend Praxis Flow ships: a small, widely known Node.js API.");
  }

  // Deployment --------------------------------------------------------------
  const deployment: string[] = [];
  const targets: Array<[string, string[]]> = [
    ["vercel", ["vercel"]],
    ["netlify", ["netlify"]],
    ["railway", ["railway"]],
    ["render", ["render.com", "render"]],
    ["docker", ["docker", "container", "containers", "self-host", "self host", "own server", "vps"]],
  ];
  for (const [target, terms] of targets) {
    const term = text.wants(...terms);
    if (!term) continue;
    if ((target === "vercel" || target === "netlify") && projectType === "backend") {
      const name = target === "vercel" ? "Vercel" : "Netlify";
      notes.push(`${name} hosts frontends, and this project has none, so ${name} was left out.`);
      continue;
    }
    if ((target === "railway" || target === "render") && projectType === "frontend") {
      notes.push(`${target} hosts backends, and this project has none, so it was left out.`);
      continue;
    }
    deployment.push(target);
  }
  explain(
    "deployment",
    deployment,
    deployment.length > 0
      ? `Deployment files for ${deployment.join(", ")}, as named.`
      : "No deployment files until you choose a host; add them later with --deploy.",
  );

  const packageManager = text.wants("pnpm", "yarn", "bun") ?? "npm";
  explain("packageManager", packageManager, packageManager === "npm" ? "npm ships with Node.js, so there is nothing extra to install." : `${packageManager} was named.`);

  const config = validateConfig({
    schemaVersion: LEGACY_SCHEMA_VERSION,
    name,
    projectType,
    language,
    ...(frontend ? { frontend } : {}),
    ...(backend ? { backend } : {}),
    deployment,
    packageManager,
  });
  return { config, explanations, notes, summary: summarize(config) };
}

function finishPro(
  text: Text,
  name: string,
  proStack: string | undefined,
  explanations: Explanation[],
  notes: string[],
  explain: (field: string, value: unknown, why: string) => void,
): Proposal {
  let stack: "python-django" | "go-gin";
  const goTerms = ["golang", "go gin", "gin framework", "go backend", "go api", "go service", "written in go", "in go"];
  if ((proStack && goTerms.includes(proStack)) || (!proStack && text.wants("high performance", "low latency", "low memory"))) {
    stack = "go-gin";
    explain("pro.stack", stack, proStack ? `${proStack} was named.` : "Go compiles to small, fast services with low memory use.");
  } else {
    stack = "python-django";
    explain("pro.stack", stack, proStack ? `${proStack} was named.` : "Django is quick to build with and widely known; choose go-gin for raw speed.");
  }

  const minimal = text.wants("minimal", "bare", "barebones", "core only", "lean");
  const requested: ProCapability[] = minimal ? [] : [...recommendedCapabilities()];
  if (minimal) {
    explain("pro.requestedCapabilities", [], `"${minimal}": starting from the core API with no extra capabilities.`);
  } else {
    explain("pro.requestedCapabilities", recommendedCapabilities(), "The recommended baseline: Redis, background jobs, Sentry, Prometheus, OpenTelemetry and Nginx.");
  }
  const cloudTerm = text.wants("aws", "amazon", "azure", "microsoft", "gcp", "google cloud");
  for (const [capability, terms] of CAPABILITY_KEYWORDS) {
    const rejected = text.rejects(...terms);
    if (rejected && requested.includes(capability)) {
      requested.splice(requested.indexOf(capability), 1);
      explain("pro.requestedCapabilities", `-${capability}`, `Left out: the description says no ${rejected}.`);
      continue;
    }
    const term = text.wants(...terms) ?? (capability === "terraform" && cloudTerm ? cloudTerm : undefined);
    if (!term || requested.includes(capability)) continue;
    requested.push(capability);
    explain("pro.requestedCapabilities", `+${capability}`, `"${term}": ${PRO_CAPABILITY_DETAILS[capability][1]}`);
  }
  if (requested.includes("kubernetes") || requested.includes("terraform")) {
    for (const capability of recommendedCapabilities(requested)) {
      if (requested.includes(capability) || minimal) continue;
      requested.push(capability);
      explain("pro.requestedCapabilities", `+${capability}`, `Recommended once the API runs on Kubernetes: ${PRO_CAPABILITY_DETAILS[capability][1]}`);
    }
  }
  const resolved = resolveProCapabilities(requested);
  const added = resolved.filter((capability) => !requested.includes(capability));
  if (added.length > 0) {
    explain("pro.resolvedCapabilities", added, "Added because the chosen capabilities need them.");
  }
  let cloud: string | undefined;
  if (resolved.includes("terraform")) {
    cloud = cloudTerm === "azure" || cloudTerm === "microsoft" ? "azure" : cloudTerm === "gcp" || cloudTerm === "google cloud" ? "gcp" : "aws";
    explain("pro.cloud", cloud, cloudTerm ? `${cloudTerm} was named.` : "Terraform needs a cloud and none was named, so AWS; change it with --cloud azure or --cloud gcp.");
    if (!cloudTerm) notes.push("The cloud defaulted to AWS. Confirm it before creating the project.");
  }
  const config = validateConfig({
    schemaVersion: LEGACY_SCHEMA_VERSION,
    name,
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolved,
      ...(cloud ? { cloud } : {}),
    },
  });
  return { config, explanations, notes, summary: summarize(config) };
}

export function summarize(config: PraxisConfig): string {
  if (config.projectType === "pro-backend") {
    const stack = config.pro.stack === "go-gin" ? "Go + Gin" : "Django";
    const count = config.pro.resolvedCapabilities.length;
    return `A production ${stack} backend named ${config.name} with ${count} capabilit${count === 1 ? "y" : "ies"}${config.pro.cloud ? ` on ${config.pro.cloud.toUpperCase()}` : ""}.`;
  }
  const parts: string[] = [];
  if (config.frontend) {
    const ui = config.frontend.ui?.mode === "template" ? ` with the ${config.frontend.ui.style} hero` : "";
    const article = /^[aeiou]/.test(config.frontend.framework) ? "an" : "a";
    parts.push(`${article} ${config.frontend.framework} frontend${ui}`);
  }
  if (config.backend) {
    const details = [
      config.backend.database !== "none" ? config.backend.database : undefined,
      config.backend.auth !== "none" ? `${config.backend.auth} auth` : undefined,
      config.backend.cache !== "none" ? config.backend.cache : undefined,
    ].filter(Boolean);
    parts.push(`an Express API${details.length ? ` (${details.join(", ")})` : ""}`);
  }
  return `${config.name}: ${parts.join(" and ")}, in ${config.language === "typescript" ? "TypeScript" : "JavaScript"}.`;
}
