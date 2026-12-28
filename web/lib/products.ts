import uiTemplates from "./ui-templates.json";
import { catalog, capabilityLabel } from "./questionnaire";

/** Praxis is one product (Praxis 2.0); the key names the page content. */
export type ProductKey = "praxis";
const TEMPLATES = uiTemplates.length;

// Capability facts, read from the CLI's catalog (web/lib/cli-options.json).
const CAPABILITY_IDS = catalog.questions
  .find((question) => question.key === "capabilities")!
  .values.map((value) => value.value)
  .filter((value) => value !== "recommended" && value !== "none");
export const CAPABILITY_COUNT = String(CAPABILITY_IDS.length);
const directlyAdding = (target: string) =>
  CAPABILITY_IDS.filter((id) => id !== "terraform" && (catalog.constraints.capabilityImplications[id] ?? []).includes(target));
const listOf = (ids: string[]) => {
  const labels = ids.map((id, i) => (i === 0 ? capabilityLabel(id) : capabilityLabel(id).toLowerCase()));
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}` : labels.join("");
};
/** Which capabilities add Kubernetes or Terraform, e.g. "Autoscaling, high availability and cloud secrets add Kubernetes. ..." */
export const INFRASTRUCTURE_NOTE = `${listOf(directlyAdding("kubernetes"))} add Kubernetes. ${listOf(directlyAdding("terraform"))} add Terraform, which also adds Kubernetes and needs AWS, Azure or GCP.`;

export const TAGLINE = "The architecture foundation for agentic development.";

export const products = {
  praxis: {
    name: "Praxis",
    tagline: TAGLINE,
    command: "npm i -g praxiflow",
    docs: "/docs",
    colors: { brand: "#2563eb", soft: "#bfdbfe", ink: "#1d4ed8", deep: "#172554", shade: "#99a8db", halo: "#dbeafe", paper: "#f3f7ff" },
    hero: {
      line1: "One architecture,",
      line2: "enforced over time.",
      lede: "The architecture foundation for agentic development. Choose server or serverless once; Praxis writes a production-ready project and keeps every agent's change inside its architecture.",
      result: "Resolved Express with PostgreSQL, JWT and background jobs, wrote shop/ and praxis.architecture.json. Nothing partial.",
      stat: ["5", "backends, one layout contract"] as [string, string],
      meta: "Express · Django · Gin · Convex · Supabase",
    },
    film: { src: "/films/praxis-flow-story.mp4", poster: "/films/flow-poster.webp", title: "Watch the story", duration: "0:49" },
    stackLine: "Praxis writes ordinary framework code, in each framework's own idiom, that your team owns.",
    previewTitle: "Create a project",
    featureTitle: ["Architecture first,", "production by default."],
    featureIntro:
      "Agents are fast but pick a different architecture on every prompt and skip the operational work production needs. Praxis gives the project one deliberate, documented architecture and keeps it enforced.",
    features: [
      ["Server or serverless, chosen once", "TypeScript + Express, Python + Django/DRF or Go + Gin with PostgreSQL, or Convex and Supabase. Every server stack follows the same layout contract: one composition root, config, platform adapters, an HTTP layer and feature modules.", ["Express", "Django", "Gin", "Convex", "Supabase"]],
      ["Production-ready from the first commit", "Typed config with production guards, JSON logs with request IDs, one error envelope, health probes, rate limits, idempotency, migrations as their own step, a non-root image and a CI with pinned actions and security scans. There is no thin variant.", ["Health probes", "Idempotency", "Trivy", "Checkov"]],
      ["A foundation agents can read and check", "praxis.architecture.json drives AGENTS.md, the feature generators and the stack's own enforcement. praxiflow add resource writes a module the Praxis way; praxiflow verify reports every finding with its file, line, rule and fix.", ["praxis.architecture.json", "add resource", "verify", "MCP"]],
      [`${CAPABILITY_COUNT} capabilities, ${TEMPLATES} landing ${TEMPLATES === 1 ? "page" : "pages"}`, `Jobs, email, storage, search, realtime, Kafka, observability, Kubernetes and Terraform on every server stack, and the ones that apply on Convex and Supabase. Next.js, Vite React, Vue, Astro or Angular frontends, with ${TEMPLATES === 1 ? "a scroll-driven landing page" : `${TEMPLATES} scroll-driven landing pages`} on every one of them, and SEO and AI-search basics in every site.`, ["Capabilities", "Kubernetes", "Terraform", "Landing pages", "SEO and llms.txt"]],
    ],
    metric: [CAPABILITY_COUNT, "capabilities on every server stack"],
    metricNote: `Each one arrives with the wiring it depends on and a behavioural spec that proves it runs: Redis before jobs, settings before the patches that extend them. ${INFRASTRUCTURE_NOTE}`,
    tryTitle: ["Try the", "questionnaire."],
    tryIntro:
      "The questions the CLI asks, read from its own catalog. Choices it would reject are greyed out with the reason, and you finish with a command that creates the project without prompts.",
    proofTitle: ["Chosen once.", "Enforced every day."],
    proofDescription:
      "The architecture is written down for people and agents, generated from one record, and checked on every change, so it does not drift.",
    proofCards: [
      ["Architecture record", "praxis.architecture.json lists the layers, rules, contracts, anchors, features and commands. AGENTS.md, ARCHITECTURE.md, the folder notes and the enforcement config are written from it, and praxiflow sync keeps them current."],
      ["Feature generators", "add resource, endpoint, job and migration (and function, internal or rpc on serverless) write code at the anchors, deterministic and never overwriting, and leave the project passing its own lint, tests and architecture check."],
      ["One check for agents", "praxiflow verify runs format, lint, types, the architecture check, the OpenAPI contract, doctor, the tests and the runtime probes, with one JSON result. The generated CI runs it too."],
      ["Enforcement in CI", "dependency-cruiser, import-linter, go-arch-lint, ESLint rules or SQL and RLS checks, generated from the record. A route that reaches into another module's repository fails with the rule and the fix."],
      ["MCP and Claude Code", "Every command that reads or changes a project is an MCP tool with the same inputs and output. The Claude Code plugin's skill proposes, creates, generates and verifies."],
      ["Ownership preserved", "Generated source is ordinary framework code with no runtime dependency on Praxis. Your team owns it, audits it and evolves it."],
    ],
    ctaTitle: ["Give your agents", "an architecture."],
    ctaDescription: "Start the guided builder, or commit a configuration for repeatable generation. Praxis is free and source-available; what it generates is yours.",
  },
} as const;

export type ProductContent = (typeof products)[ProductKey];

/** The generation pipeline, as the README describes it. */
export const pipeline = [
  ["Intent", "CLI answers, flags or praxis.config.json"],
  ["Validate", "Schema version 4 checks every choice and combination"],
  ["Resolve", "Ordered modules and capability closure"],
  ["Compose", "Overlays, packages, env and patches, in staging"],
  ["Foundation", "The architecture record, agent files and enforcement"],
] as const;
