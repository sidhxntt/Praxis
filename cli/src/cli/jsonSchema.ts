import {
  AUTH_PROVIDERS,
  BACKEND_FRAMEWORKS,
  CACHE_PROVIDERS,
  CURRENT_SCHEMA_VERSION,
  DATABASES,
  DEPLOYMENT_TARGETS,
  FLOW_SCHEMA_VERSIONS,
  FRONTEND_FRAMEWORKS,
  LANGUAGES,
  PACKAGE_MANAGERS,
  PRO_SCHEMA_VERSIONS,
  STYLINGS,
} from "../config/schema";
import { cloudProviders, proCapabilities, proStacks, resolveProCapabilities } from "../config/pro";
import { UI_STYLE_IDS, UI_TEMPLATE_FRAMEWORKS } from "../ui/catalog";
import { PRO_CAPABILITY_DETAILS, questionFor } from "./catalog";

type Schema = Record<string, unknown>;

function describe(key: Parameters<typeof questionFor>[0]): string {
  const question = questionFor(key);
  const values = question.values
    .filter((item) => item.value !== "none" || key !== "deploy")
    .map((item) => `${item.value}: ${item.description}`)
    .join(" ");
  return `${question.question}. Flag: ${question.flag}. ${values}`;
}

/**
 * JSON Schema (draft-07, which every common editor understands) for
 * praxis.config.json and for team presets. It is built from the same value
 * lists validateConfig uses, and the copy committed at
 * cli/schema/praxis.config.schema.json is checked against this output by the
 * test suite. validateConfig remains the authority: the schema expresses the
 * same rules so editors and agents see them before running Praxis.
 */
export function buildConfigSchema(): Schema {
  const name = {
    type: "string",
    minLength: 1,
    maxLength: 214,
    pattern: "^[a-zA-Z0-9][a-zA-Z0-9._-]*$",
    description:
      "Project and folder name. Lowercase letters, digits and hyphens work for every target; npm, Docker Compose, Kubernetes and Terraform each add rules that Praxis checks and explains.",
  };
  const frontend: Schema = {
    type: "object",
    description: "The web frontend. Required for fullstack and frontend projects; not allowed for backend projects.",
    additionalProperties: false,
    properties: {
      framework: { enum: [...FRONTEND_FRAMEWORKS], description: describe("framework") },
      styling: { enum: [...STYLINGS], description: describe("styling") },
      ui: {
        description: "Landing page: the plain starter, or one of the heroes (next and vite only). Defaults to the starter.",
        oneOf: [
          {
            type: "object",
            additionalProperties: false,
            required: ["mode"],
            properties: { mode: { const: "starter" } },
          },
          {
            type: "object",
            additionalProperties: false,
            required: ["mode", "style"],
            properties: {
              mode: { const: "template" },
              style: { enum: [...UI_STYLE_IDS], description: describe("ui") },
            },
          },
        ],
      },
    },
    allOf: [
      {
        if: {
          required: ["ui"],
          properties: { ui: { required: ["mode"], properties: { mode: { const: "template" } } } },
        },
        then: { properties: { framework: { enum: [...UI_TEMPLATE_FRAMEWORKS] } } },
      },
    ],
  };
  const backend: Schema = {
    type: "object",
    description: "The Express API. Required for fullstack and backend projects; not allowed for frontend projects.",
    additionalProperties: false,
    properties: {
      framework: { enum: [...BACKEND_FRAMEWORKS], description: describe("backend") },
      database: { enum: [...DATABASES], description: describe("database") },
      auth: { enum: [...AUTH_PROVIDERS], description: describe("auth") },
      cache: { enum: [...CACHE_PROVIDERS], description: describe("cache") },
    },
    allOf: [
      {
        if: { required: ["auth"], properties: { auth: { const: "self-hosted" } } },
        then: { properties: { database: { not: { const: "none" } } } },
      },
    ],
  };
  const terraformCapabilities = proCapabilities.filter((item) =>
    resolveProCapabilities([item]).includes("terraform"),
  );
  const capability = {
    enum: [...proCapabilities],
    description: proCapabilities
      .map((item) => `${item}: ${PRO_CAPABILITY_DETAILS[item][1]}`)
      .join(" "),
  };
  const pro: Schema = {
    type: "object",
    description: "Production Backend settings. Required when projectType is pro-backend.",
    additionalProperties: false,
    properties: {
      stack: { enum: [...proStacks], description: describe("stack") },
      requestedCapabilities: {
        type: "array",
        uniqueItems: true,
        items: capability,
        description: "Capabilities you asked for.",
      },
      resolvedCapabilities: {
        type: "array",
        uniqueItems: true,
        items: capability,
        description:
          "requestedCapabilities plus the capabilities they add, in catalog order. Praxis writes it; in a preset it may be left out and is then computed.",
      },
      cloud: { enum: [...cloudProviders], description: describe("cloud") },
    },
    allOf: [
      {
        // Terraform, chosen directly or added by another capability, needs a
        // cloud; without Terraform a cloud is not allowed.
        if: {
          anyOf: [
            { required: ["requestedCapabilities"], properties: { requestedCapabilities: { contains: { enum: terraformCapabilities } } } },
            { required: ["resolvedCapabilities"], properties: { resolvedCapabilities: { contains: { const: "terraform" } } } },
          ],
        },
        then: { required: ["cloud"] },
        else: { properties: { cloud: false } },
      },
    ],
  };

  const flowRequired = ["language", "deployment", "packageManager"];
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    title: "Praxis configuration (praxis.config.json)",
    description:
      `The intent record Praxis writes to praxis.config.json, and the format praxiflow --config reads. A file with "extends" is a team preset layered over the files it names, and may leave out any field. Current schemaVersion: ${CURRENT_SCHEMA_VERSION}. Print this schema with: praxiflow schema`,
    type: "object",
    additionalProperties: false,
    properties: {
      $schema: { type: "string", description: "URL of this schema, for editors." },
      extends: {
        description:
          "Team preset: a path, or a list of paths, to configuration files this one is laid over. Relative to this file. Objects merge key by key; other values are replaced.",
        oneOf: [
          { type: "string", minLength: 1 },
          { type: "array", minItems: 1, items: { type: "string", minLength: 1 } },
        ],
      },
      schemaVersion: {
        enum: [...new Set([...FLOW_SCHEMA_VERSIONS, ...PRO_SCHEMA_VERSIONS])].sort(),
        description: `Format version. Praxis writes ${CURRENT_SCHEMA_VERSION}; Flow 1 and Pro 2 are still read. Defaults to ${CURRENT_SCHEMA_VERSION} when left out.`,
      },
      praxisVersion: {
        type: "string",
        pattern: "^\\d+\\.\\d+\\.\\d+[0-9A-Za-z.+-]*$",
        description: "Version of Praxis that wrote the record. Rerun with npx praxiflow@<praxisVersion> for an identical result.",
      },
      modules: {
        type: "array",
        items: { type: "string", minLength: 1 },
        description: "Provenance: the template modules this Praxis version composed, in order. Praxis resolves modules again when it reads the file and notes any difference.",
      },
      fingerprints: {
        type: "string",
        pattern: "^sha256:[0-9a-f]{64}$",
        description: "Provenance: the SHA-256 of praxis.fingerprints.json, which records a SHA-256 of every file as Praxis wrote it. praxiflow doctor and diff use it to tell the project's edits from template changes in later Praxis versions. Written by create, add and doctor --fix.",
      },
      name,
      projectType: {
        enum: ["fullstack", "frontend", "backend", "pro-backend"],
        description: describe("type").replace("pro:", "pro-backend:"),
      },
      language: { enum: [...LANGUAGES], description: describe("language") },
      frontend,
      backend,
      deployment: {
        type: "array",
        uniqueItems: true,
        items: { enum: [...DEPLOYMENT_TARGETS] },
        description: `${describe("deploy")} An empty list writes no deployment files.`,
      },
      packageManager: { enum: [...PACKAGE_MANAGERS], description: describe("packageManager") },
      packageManagerVersion: {
        type: "string",
        pattern: "^\\d+\\.\\d+\\.\\d+$",
        description:
          "Exact release of the package manager, written to package.json's packageManager field and used by the Dockerfiles, CI and deploy files. Praxis records the installed tool's version (or its default) when it generates a project; keep it to regenerate with the same pin. Yarn must be 1.x.",
      },
      pro,
      installDependencies: {
        type: "boolean",
        description: "Deprecated and ignored when read. A per-run choice: pass --no-install instead.",
      },
      initializeGit: {
        type: "boolean",
        description: "Deprecated and ignored when read. A per-run choice: pass --no-git instead.",
      },
    },
    allOf: [
      // Pro and Flow records have different sections.
      {
        if: { required: ["projectType"], properties: { projectType: { const: "pro-backend" } } },
        then: {
          properties: {
            language: false,
            frontend: false,
            backend: false,
            deployment: false,
            packageManager: false,
            packageManagerVersion: false,
          },
        },
      },
      {
        if: { required: ["projectType"], properties: { projectType: { not: { const: "pro-backend" } } } },
        then: { properties: { pro: false } },
      },
      { if: { required: ["projectType"], properties: { projectType: { const: "backend" } } }, then: { properties: { frontend: false } } },
      { if: { required: ["projectType"], properties: { projectType: { const: "frontend" } } }, then: { properties: { backend: false } } },
      // Angular is TypeScript only.
      {
        if: {
          required: ["frontend"],
          properties: { frontend: { required: ["framework"], properties: { framework: { const: "angular" } } } },
        },
        then: { properties: { language: { const: "typescript" } } },
      },
      // Vercel and Netlify host a frontend; Railway and Render host a backend.
      {
        if: { required: ["projectType"], properties: { projectType: { const: "backend" } } },
        then: { properties: { deployment: { items: { not: { enum: ["vercel", "netlify"] } } } } },
      },
      {
        if: { required: ["projectType"], properties: { projectType: { const: "frontend" } } },
        then: { properties: { deployment: { items: { not: { enum: ["railway", "render"] } } } } },
      },
      // A complete record (anything without "extends") needs every section for its type.
      {
        if: { not: { required: ["extends"] } },
        then: {
          required: ["name", "projectType"],
          properties: {
            frontend: { required: ["framework", "styling"] },
            backend: { required: ["framework", "database", "auth", "cache"] },
            pro: { required: ["stack", "requestedCapabilities"] },
          },
          allOf: [
            {
              if: { required: ["projectType"], properties: { projectType: { const: "pro-backend" } } },
              then: { required: ["pro"] },
              else: { required: flowRequired },
            },
            {
              if: { required: ["projectType"], properties: { projectType: { enum: ["fullstack", "frontend"] } } },
              then: { required: ["frontend"] },
            },
            {
              if: { required: ["projectType"], properties: { projectType: { enum: ["fullstack", "backend"] } } },
              then: { required: ["backend"] },
            },
          ],
        },
      },
    ],
  };
}

/** The schema as committed and printed: two-space JSON with a trailing newline. */
export function formatConfigSchema(): string {
  return `${JSON.stringify(buildConfigSchema(), null, 2)}\n`;
}
