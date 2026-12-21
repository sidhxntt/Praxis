import uiTemplates from "./ui-templates.json";
import { catalog, capabilityLabel } from "./questionnaire";

export type ProductKey = "flow" | "pro";
const HEROES = String(uiTemplates.length);

// Pro capability facts, read from the CLI's catalog (web/lib/cli-options.json).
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

const WIKI = "https://github.com/sidhxntt/Praxis/wiki/Agent-Guide";

export const products = {
  flow: {
    name: "Praxis Flow",
    shortName: "Flow",
    other: { name: "Praxis Pro", href: "/pro" },
    command: "npx praxiflow",
    wiki: WIKI,
    colors: { brand: "#2563eb", soft: "#bfdbfe", ink: "#1d4ed8", deep: "#172554", shade: "#99a8db", halo: "#dbeafe", paper: "#f3f7ff" },
    hero: {
      line1: "Your whole stack,",
      line2: "composed to order.",
      lede: "Pick the stack. Praxis validates every choice and writes one coherent, reproducible repository.",
      result: "Resolved 6 modules, composed them in staging, then wrote my-app/. Nothing partial.",
      stat: [HEROES, "landing-page heroes ship with the CLI"] as [string, string],
      meta: "Next.js · Vite · Vue · Astro · Angular · Express",
    },
    film: { src: "/films/praxis-flow-story.mp4", poster: "/films/flow-poster.webp", title: "Watch the story", duration: "0:49" },
    stackLine: "Praxis Flow generates native projects across the tools teams already use.",
    previewTitle: "Create a project",
    featureTitle: ["Built around", "explicit choices."],
    featureIntro:
      "Choose the parts of your stack. Praxis validates compatibility, composes versioned modules, and writes a complete source tree.",
    features: [
      ["Your frontend, natively generated", "Generate Next.js, Vite React, Vue, Astro, or Angular projects in the framework's own conventions—not through a generic wrapper.", ["Next.js", "Vite React", "Vue", "Astro", "Angular"]],
      [`${HEROES} landing-page heroes`, "Preview each animated hero live, on desktop or phone, then drop it into a Next.js or Vite project exactly as it was designed.", ["Live previews", "Desktop + phone", "DESIGN.md"]],
      ["Backend without lock-in", "Compose Express with PostgreSQL or MongoDB, self-hosted, Clerk or Supabase sign-in, Redis or Memcached, and deployment files for Vercel, Netlify, Railway, Render or Docker that install from your lockfile. The API ships an OpenAPI file its tests keep in step with the routes.", ["Express", "PostgreSQL", "MongoDB", "OpenAPI"]],
      ["Deterministic by design", "The same Praxis version and configuration resolve the same bundled modules, with collision checks before anything is written.", ["praxis.config.json", "--config", "CI"]],
    ],
    metric: [HEROES, "landing-page heroes"],
    metricNote: "Every hero ships as one self-contained React component with its pictures, self-hosted fonts, a theme.css of its design tokens and a DESIGN.md that lists its props.",
    tryTitle: ["Try the", "questionnaire."],
    tryIntro:
      "The questions the CLI asks, read from its own catalog. Choices it would reject are greyed out with the reason, and you finish with a command that creates the project without prompts.",
    proofTitle: ["One flow.", "Every decision explicit."],
    proofDescription:
      "Praxis Flow keeps generated projects understandable by making every important choice visible in the CLI and configuration file.",
    proofCards: [
      ["Interactive", "Answer a guided questionnaire, see the plan and confirm before anything is written. Each step shows its time, and the next steps paste straight into a shell."],
      ["Config-driven", "Commit praxis.config.json and reproduce the same project in CI or across a team, or answer every question with a flag."],
      ["Local gallery", "Template previews and source files ship with the CLI; your choice goes straight back to the terminal."],
      ["Atomic output", "Praxis validates the complete composition before writing the destination directory."],
      ["After day one", "praxiflow add brings one more module with the same wiring, doctor checks the project and doctor --fix repairs older ones, diff shows what changed, and client types your API."],
      ["Agent-ready", "Every project carries AGENTS.md, ARCHITECTURE.md and CLAUDE.md. praxiflow mcp and the Claude Code plugin let an agent propose, preview, create and extend projects."],
    ],
    ctaTitle: ["Compose your next project", "in one command."],
    ctaDescription: "Start the guided builder, or commit a configuration for repeatable generation.",
  },
  pro: {
    name: "Praxis Pro",
    shortName: "Pro",
    other: { name: "Praxis Flow", href: "/" },
    command: "npx praxiflow",
    wiki: WIKI,
    colors: { brand: "#047857", soft: "#a7f3d0", ink: "#065f46", deep: "#022c22", shade: "#8fbfae", halo: "#d1fae5", paper: "#f1faf6" },
    hero: {
      line1: "Production APIs,",
      line2: "built by capability.",
      lede: "Django/DRF or Go/Gin with the capabilities you pick, from auth and jobs to Terraform, wired in. Free and MIT-licensed, in the same CLI.",
      result: "Resolved Django + DRF with Redis, jobs and OpenTelemetry, then wrote api/. Nothing partial.",
      stat: [CAPABILITY_COUNT, "capabilities to compose"] as [string, string],
      meta: "Django/DRF · Go/Gin · Docker · Kubernetes · Terraform",
    },
    film: { src: "/films/praxis-pro-story.mp4", poster: "/films/pro-poster.webp", title: "Watch the story", duration: "0:53" },
    stackLine: "Praxis Pro generates production backends across the tools operations teams already run.",
    previewTitle: "Production Backend (Praxis Pro)",
    featureTitle: ["Capabilities,", "not vendor menus."],
    featureIntro:
      "Select operational capabilities while Praxis resolves opinionated, stack-specific defaults and their dependencies.",
    features: [
      ["Two production stacks", "Choose Python with Django/DRF or Go with Gin. Each output follows its ecosystem's native project and dependency conventions.", ["Django + DRF", "Go + Gin"]],
      ["Capabilities over vendor menus", "Ask for authentication, caching, jobs, email, storage, search, realtime or Kafka; Sentry, Prometheus, OpenTelemetry or ELK; autoscaling, high availability, edge protection or disaster recovery. Praxis selects compatible defaults.", ["Auth", "Jobs", "Search", "Kafka", "Prometheus"]],
      ["Operational wiring included", "Generate Docker Compose, health checks, structured configuration, security middleware, an OpenAPI description and CI alongside application code. Images install only what pdm.lock or go.sum pins, and CI scans for secrets, vulnerable dependencies and misconfigured infrastructure.", ["Docker Compose", "Health checks", "Trivy", "Checkov"]],
      ["Cloud-aware infrastructure", `Docker Compose is always there; Kubernetes and Terraform for AWS, Azure or GCP are opt-in. ${INFRASTRUCTURE_NOTE}`, ["Kubernetes", "AWS", "Azure", "GCP"]],
    ],
    metric: [CAPABILITY_COUNT, "capabilities"],
    metricNote: "Each one arrives with the wiring it depends on: Redis before jobs, settings before the patches that extend them.",
    tryTitle: ["Try the", "capability picker."],
    tryIntro:
      "The Production Backend questions from the CLI, in its order and with its defaults pre-ticked. See what each capability adds, including Kubernetes and Terraform, and copy the command.",
    proofTitle: ["Production,", "composed."],
    proofDescription:
      "praxis.config.json records the capabilities you asked for and the ones they added, and each one is generated from bundled, tested modules.",
    proofCards: [
      ["Capability graph", "Dependencies are resolved before generation, so selected modules arrive with the wiring they require."],
      ["Stack-specific output", "Django and Go implementations share intent while retaining native architecture and tooling."],
      ["Infrastructure optional", "Start with Docker Compose and add Kubernetes or cloud Terraform only when the project needs it."],
      ["CI that passes", "Gitleaks; golangci-lint, govulncheck and gosec, or ruff, mypy, bandit and pip-audit; Trivy, Checkov, an SBOM and praxiflow doctor. Green on its first push to GitHub on both stacks, with every capability and with none."],
      ["After day one", "praxiflow add brings a capability later with the same wiring; doctor, doctor --fix and diff keep the project honest, and client types the API for a frontend."],
      ["Ownership preserved", "Generated source is ordinary application code. Your team owns it, audits it, and evolves it."],
    ],
    ctaTitle: ["Start with production capabilities,", "not boilerplate."],
    ctaDescription:
      "Run npx praxiflow and choose Production Backend (Pro). Praxis Pro is free and MIT-licensed: there is no paid tier, licence key or account.",
  },
} as const;

export type ProductContent = (typeof products)[ProductKey];

/** The generation pipeline, as the README describes it. */
export const pipeline = [
  ["Intent", "CLI answers or praxis.config.json"],
  ["Validate", "Schema checks every choice and combination"],
  ["Resolve", "Ordered module IDs and capability closure"],
  ["Compose", "Overlays, packages, env and patches, in staging"],
  ["Publish", "A standalone repository, written all at once"],
] as const;
