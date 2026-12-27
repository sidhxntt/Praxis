import { z } from "zod";
import {
  CAPABILITIES,
  CLOUD_PROVIDERS,
  REQUESTABLE_CAPABILITIES,
  resolveCapabilities,
  serverlessRefusal,
  SERVERLESS_PLATFORMS,
} from "../config/capabilities";
import { MAX_INFRA_NAME_LENGTH, NAME_PATTERNS, NameTarget } from "../config/name";
import { pendingEntry } from "../config/transition";
import {
  BACKEND_DEPLOYMENT_TARGETS,
  CLERK_SUPABASE_FRAMEWORKS,
  CLERK_SUPABASE_REFUSALS,
  configV4Shape,
  CONVEX_CLERK_FRAMEWORKS,
  FRONTEND_DEPLOYMENT_TARGETS,
  SCHEMA_VERSION_4,
  SERVER_STACKS,
} from "../config/v4";
import { UI_STYLES } from "../ui/catalog";

type Schema = Record<string, unknown>;

/**
 * The validator's refusals that JSON Schema cannot express. The schema's
 * $comment lists them, and cli/tests/cli/jsonSchema.test.ts keeps a
 * configuration for each that the validator refuses and the schema accepts.
 * Every other refusal is in the schema, and that test checks, over a
 * generated set of configurations, that the two always agree.
 */
export const RULES_NOT_IN_SCHEMA = [
  {
    id: "resolved-closure",
    rule: "backend.capabilities.resolved, when present, must equal what the requested capabilities, the authentication answers and the infrastructure resolve to, with everything they imply, in catalog order. JSON Schema cannot compute that closure or compare the order; leave resolved out and Praxis computes it.",
  },
  {
    id: "preset-merge",
    rule: "A team preset (a file with extends) is checked after it is merged with the files it extends. The schema checks each file on its own, so a rule whose facts sit in different files (a Django backend in one, packageManager in another) is checked only when Praxis reads the merged configuration.",
  },
] as const;

/**
 * JSON Schema (draft-07, which every common editor understands) for
 * praxis.config.json schema version 4 and for team presets. The structure and
 * the descriptions are generated from the Zod schema the validator uses
 * (config/v4.ts); the compatibility rules JSON Schema can express are added
 * here. The copy committed at cli/schema/praxis.config.schema.json is checked
 * against this output by the test suite. The validator remains the authority
 * (it also recomputes backend.capabilities.resolved and checks the project
 * name for every place it is written).
 *
 * A file with "extends" is a preset: it may leave out anything. Without
 * "extends" the record must be complete.
 */
export function buildConfigSchema(): Schema {
  const generated = z.toJSONSchema(configV4Shape, { target: "draft-7", io: "input" }) as Schema;
  const body = structuredClone(generated);
  delete body.$schema;
  const complete = takeRequired(body);
  // Praxis fills schemaVersion when a file leaves it out.
  complete.required = (complete.required as string[]).filter((key) => key !== "schemaVersion");

  const properties = body.properties as Record<string, Schema>;
  // The directory rule; the validator adds the npm, Compose, Kubernetes and Terraform rules and explains them.
  Object.assign(properties.name, { minLength: 1, maxLength: 214, pattern: "^[a-zA-Z0-9][a-zA-Z0-9._-]*$" });
  const backend = properties.backend;
  const [server, serverless] = backend.anyOf as Schema[];
  restrictServer(server);
  restrictServerless(serverless);
  restrictFrontend(properties.frontend);

  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    title: "Praxis configuration (praxis.config.json)",
    description:
      `The intent record Praxis writes to praxis.config.json, and the format praxiflow --config reads. A file with "extends" is a team preset layered over the files it names, and may leave out any field. Current schemaVersion: ${SCHEMA_VERSION_4}; records of versions 1 to 3 are still read and normalised. Print this schema with: praxiflow schema`,
    $comment: `Every combination praxiflow refuses is refused here too, including what this build cannot compose yet, except: ${RULES_NOT_IN_SCHEMA.map((entry) => `(${entry.id}) ${entry.rule}`).join(" ")}`,
    type: "object",
    additionalProperties: false,
    properties: {
      $schema: properties.$schema,
      extends: {
        description:
          "Team preset: a path, or a list of paths, to configuration files this one is laid over. Relative to this file. Objects merge key by key; other values are replaced.",
        oneOf: [
          { type: "string", minLength: 1 },
          { type: "array", minItems: 1, items: { type: "string", minLength: 1 } },
        ],
      },
      ...Object.fromEntries(Object.entries(properties).filter(([key]) => key !== "$schema")),
    },
    allOf: [
      // The shape decides which sections exist.
      { if: shapeIs("backend"), then: { properties: { frontend: false } } },
      { if: shapeIs("frontend"), then: { properties: { backend: false } } },
      // packageManager is for Node parts: a Django or Gin backend on its own has none.
      {
        if: {
          required: ["shape", "backend"],
          properties: {
            shape: { const: "backend" },
            backend: { required: ["stack"], properties: { stack: { enum: ["django", "gin"] } } },
          },
        },
        then: { properties: { packageManager: false, packageManagerVersion: false } },
      },
      // Railway's project file is run by an npm package: a Django or Gin backend on its own has none.
      {
        if: {
          required: ["shape", "backend"],
          properties: {
            shape: { const: "backend" },
            backend: { required: ["stack"], properties: { stack: { enum: ["django", "gin"] } } },
          },
        },
        then: { properties: { backend: { properties: { deployment: { not: { contains: { const: "railway" } } } } } } },
      },
      ...serverlessFrontendRules(),
      ...nameRules(),
      // Yarn means Yarn 1.
      {
        if: { required: ["packageManager"], properties: { packageManager: { const: "yarn" } } },
        then: { properties: { packageManagerVersion: { pattern: "^1\\.\\d+\\.\\d+$" } } },
      },
      // A complete record (anything without "extends") has every section its shape needs.
      {
        if: { not: { required: ["extends"] } },
        then: {
          ...complete,
          dependencies: { packageManagerVersion: ["packageManager"] },
          allOf: [
            ...((complete.allOf as Schema[] | undefined) ?? []),
            { if: shapeIn(["fullstack", "backend"]), then: { required: ["backend"] } },
            { if: shapeIn(["fullstack", "frontend"]), then: { required: ["frontend"] } },
            {
              if: {
                anyOf: [
                  { required: ["frontend"] },
                  { required: ["backend"], properties: { backend: { required: ["architecture"], properties: { architecture: { const: "serverless" } } } } },
                  { required: ["backend"], properties: { backend: { required: ["stack"], properties: { stack: { const: "express" } } } } },
                ],
              },
              then: { required: ["packageManager"] },
            },
          ],
        },
      },
    ],
  };
}

function shapeIs(shape: string): Schema {
  return { required: ["shape"], properties: { shape: { const: shape } } };
}

function shapeIn(shapes: string[]): Schema {
  return { required: ["shape"], properties: { shape: { enum: shapes } } };
}

/** A record whose backend has `key` set to one of `values` (in this file). */
function backendWith(key: string, values: readonly string[]): Schema {
  return { required: ["backend"], properties: { backend: { required: [key], properties: { [key]: { enum: [...values] } } } } };
}

/** The name must follow `target`'s rule (config/name.ts). */
function nameFollows(target: NameTarget): Schema {
  const infrastructure = target === "kubernetes" || target === "terraform";
  return {
    properties: {
      name: { pattern: NAME_PATTERNS[target].source, ...(infrastructure ? { maxLength: MAX_INFRA_NAME_LENGTH } : {}) },
    },
  };
}

/** Requestable capabilities whose implications bring in `target` on a server stack. */
function bringingIn(target: (typeof CAPABILITIES)[number]): (typeof CAPABILITIES)[number][] {
  return REQUESTABLE_CAPABILITIES.filter((capability) => resolveCapabilities([capability]).includes(target));
}

/**
 * The project name is written into more than the folder: the npm package
 * (Node parts), the Compose project (Django, Gin), the Python package
 * (Django), Kubernetes and Terraform resources. Each place's rule applies
 * when the configuration writes the name there (config/name.ts nameTargetsFor).
 */
function nameRules(): Schema[] {
  const kubernetesCapabilities = bringingIn("kubernetes");
  const withInfrastructure = (infrastructure: Schema): Schema => ({
    required: ["backend"],
    properties: { backend: { required: ["infrastructure"], properties: { infrastructure } } },
  });
  const terraformSet = withInfrastructure({ required: ["terraform"], properties: { terraform: { enum: [...CLOUD_PROVIDERS] } } });
  return [
    {
      if: { anyOf: [{ required: ["frontend"] }, backendWith("architecture", ["serverless"]), backendWith("stack", ["express"])] },
      then: nameFollows("npm"),
    },
    { if: backendWith("stack", ["django", "gin"]), then: nameFollows("compose") },
    { if: backendWith("stack", ["django"]), then: nameFollows("python") },
    {
      if: {
        anyOf: [
          withInfrastructure({ required: ["kubernetes"], properties: { kubernetes: { const: true } } }),
          terraformSet,
          {
            required: ["backend"],
            properties: {
              backend: {
                required: ["capabilities"],
                properties: { capabilities: { required: ["requested"], properties: { requested: { contains: { enum: kubernetesCapabilities } } } } },
              },
            },
          },
        ],
      },
      then: nameFollows("kubernetes"),
    },
    { if: terraformSet, then: nameFollows("terraform") },
  ];
}

/**
 * What a serverless backend allows beside it: Clerk needs a React frontend
 * (ConvexProviderWithClerk on Convex, the Clerk SDK's session token on
 * Supabase), and the platforms where this build has no frontend Docker image.
 */
function serverlessFrontendRules(): Schema[] {
  const clerkFrontends = (platform: string, frameworks: readonly string[]): Schema => ({
    if: {
      required: ["backend", "frontend"],
      properties: {
        backend: {
          required: ["platform", "auth"],
          properties: { platform: { const: platform }, auth: { required: ["provider"], properties: { provider: { const: "clerk" } } } },
        },
        frontend: { required: ["framework"] },
      },
    },
    then: { properties: { frontend: { properties: { framework: { enum: [...frameworks] } } } } },
  });
  const noDockerImage = SERVERLESS_PLATFORMS.filter((platform) => pendingEntry("deployment.docker", platform));
  return [
    clerkFrontends("convex", CONVEX_CLERK_FRAMEWORKS),
    clerkFrontends("supabase", CLERK_SUPABASE_FRAMEWORKS),
    ...(noDockerImage.length
      ? [{
        if: { allOf: [{ required: ["frontend"] }, backendWith("platform", noDockerImage)] },
        then: { properties: { frontend: { properties: { deployment: { not: { contains: { const: "docker" } } } } } } },
      }]
      : []),
  ];
}

/**
 * Removes every "required" from `node` (so a preset may leave anything out)
 * and returns a schema that puts them back, for complete records. A
 * discriminated union becomes "anyOf" (a partial object may fit more than one
 * branch), and its required keys apply per branch, keyed on the discriminator.
 */
function takeRequired(node: Schema): Schema {
  const mirror: Schema = {};
  if (Array.isArray(node.required)) {
    mirror.required = node.required;
    delete node.required;
  }
  const properties = node.properties as Record<string, Schema> | undefined;
  if (properties) {
    const nested: Record<string, Schema> = {};
    for (const [key, child] of Object.entries(properties)) {
      const childMirror = takeRequired(child);
      if (Object.keys(childMirror).length) nested[key] = childMirror;
    }
    if (Object.keys(nested).length) mirror.properties = nested;
  }
  if (node.items && typeof node.items === "object") takeRequired(node.items as Schema);
  const branches = (node.oneOf ?? node.anyOf) as Schema[] | undefined;
  if (branches && branches.every((branch) => branch.type === "object")) {
    const discriminator = Object.keys((branches[0].properties ?? {}) as Schema).find((key) =>
      branches.every((branch) => ((branch.properties as Record<string, Schema>)?.[key] as Schema | undefined)?.const !== undefined),
    );
    delete node.oneOf;
    node.anyOf = branches;
    if (discriminator) {
      mirror.required = [discriminator];
      mirror.allOf = branches.map((branch) => ({
        if: { properties: { [discriminator]: { const: ((branch.properties as Record<string, Schema>)[discriminator]).const } } },
        then: takeRequired(branch),
      }));
    } else {
      for (const branch of branches) takeRequired(branch);
    }
  }
  return mirror;
}

function at(node: Schema, ...keys: string[]): Schema {
  let current = node;
  for (const key of keys) current = (current.properties as Record<string, Schema>)[key];
  return current;
}

function itemsOf(node: Schema): Schema {
  return node.items as Schema;
}

function restrictFrontend(frontend: Schema): void {
  Object.assign(itemsOf(at(frontend, "deployment")), { enum: [...FRONTEND_DEPLOYMENT_TARGETS] });
  at(frontend, "deployment").uniqueItems = true;
  frontend.allOf = [
    {
      if: { required: ["framework"], properties: { framework: { const: "angular" } } },
      then: { properties: { language: { const: "typescript" } } },
    },
    // One rule per landing-page template: the frameworks it ships for, read from its manifest
    // (uiStyleFrameworks). Each has its own block, so porting one
    // changes only that block when the schema is regenerated.
    ...UI_STYLES.map((style) => ({
      if: {
        required: ["ui"],
        properties: { ui: { required: ["mode", "style"], properties: { mode: { const: "template" }, style: { const: style.id } } } },
      },
      then: { properties: { framework: { enum: [...style.frameworks] } } },
    })),
  ];
}

/** Capabilities that bring in Terraform, which needs a cloud. */
const TERRAFORM_IMPLIERS = REQUESTABLE_CAPABILITIES.filter((capability) => resolveCapabilities([capability]).includes("terraform"));

function restrictServer(server: Schema): void {
  const requested = at(server, "capabilities", "requested");
  requested.items = { enum: [...REQUESTABLE_CAPABILITIES] };
  requested.uniqueItems = true;
  at(server, "capabilities", "resolved").uniqueItems = true;
  Object.assign(itemsOf(at(server, "deployment")), { enum: [...BACKEND_DEPLOYMENT_TARGETS] });
  at(server, "deployment").uniqueItems = true;
  server.allOf = [
    // Fine-grained permissions build on the built-in JWT accounts.
    {
      if: { required: ["auth"], properties: { auth: { required: ["fineGrained"], properties: { fineGrained: { const: true } } } } },
      then: { properties: { auth: { properties: { provider: { const: "jwt" } } } } },
    },
    // Clerk and Supabase Auth include social sign-in.
    {
      if: { required: ["auth"], properties: { auth: { required: ["social"], properties: { social: { const: true } } } } },
      then: { properties: { auth: { properties: { provider: { enum: ["none", "jwt"] } } } } },
    },
    // Hosted sign-in this build does not compose on a stack yet (config/transition.ts PENDING).
    ...(["clerk", "supabase"] as const).flatMap((provider) => {
      const stacks = SERVER_STACKS.filter((stack) => pendingEntry(`auth.${provider}`, stack));
      return stacks.length
        ? [{
          if: {
            required: ["stack", "auth"],
            properties: { stack: { enum: stacks }, auth: { required: ["provider"], properties: { provider: { const: provider } } } },
          },
          then: { properties: { auth: { properties: { provider: { not: { const: provider } } } } } },
        }]
        : [];
    }),
    // A capability that brings in Terraform needs the cloud.
    {
      if: {
        required: ["capabilities"],
        properties: { capabilities: { required: ["requested"], properties: { requested: { contains: { enum: TERRAFORM_IMPLIERS } } } } },
      },
      then: {
        required: ["infrastructure"],
        properties: { infrastructure: { required: ["terraform"], properties: { terraform: { enum: [...CLOUD_PROVIDERS] } } } },
      },
    },
  ];
}

function restrictServerless(serverless: Schema): void {
  const requested = at(serverless, "capabilities", "requested");
  const applies = (capability: (typeof CAPABILITIES)[number]) =>
    SERVERLESS_PLATFORMS.some((platform) => !serverlessRefusal(capability, platform));
  requested.items = { enum: REQUESTABLE_CAPABILITIES.filter(applies) };
  requested.uniqueItems = true;
  at(serverless, "capabilities", "resolved").uniqueItems = true;
  at(serverless, "environments").uniqueItems = true;
  serverless.allOf = [
    ...SERVERLESS_PLATFORMS.map((platform) => ({
      if: { required: ["platform"], properties: { platform: { const: platform } } },
      then: {
        properties: {
          capabilities: {
            properties: {
              requested: {
                items: { not: { enum: CAPABILITIES.filter((capability) => serverlessRefusal(capability, platform)) } },
              },
            },
          },
        },
      },
    })),
    // Clerk includes social sign-in: auth.social turns on the platform's own providers.
    {
      if: { required: ["auth"], properties: { auth: { required: ["social"], properties: { social: { const: true } } } } },
      then: { properties: { auth: { properties: { provider: { const: "platform" } } } } },
    },
    // Clerk on Supabase: capabilities keyed to Supabase Auth users are not offered beside it.
    {
      if: {
        required: ["platform", "auth"],
        properties: { platform: { const: "supabase" }, auth: { required: ["provider"], properties: { provider: { const: "clerk" } } } },
      },
      then: clerkOnSupabase(),
    },
    // dev and prod are always deployed.
    {
      if: { required: ["environments"] },
      then: { properties: { environments: { allOf: [{ contains: { const: "dev" } }, { contains: { const: "prod" } }] } } },
    },
  ];
}

/**
 * CLERK_SUPABASE_REFUSALS as a schema: no requested capability whose
 * implications on Supabase reach a refused one, and no fineGrained.
 */
function clerkOnSupabase(): Schema {
  const refused = Object.keys(CLERK_SUPABASE_REFUSALS);
  const keep = (implied: (typeof CAPABILITIES)[number]) => !serverlessRefusal(implied, "supabase");
  const reaches = (root: (typeof CAPABILITIES)[number]) => resolveCapabilities([root], keep).some((capability) => refused.includes(capability));
  const requested = REQUESTABLE_CAPABILITIES.filter(reaches);
  const auth: Record<string, Schema> = {};
  if (reaches("fine-grained-auth")) auth.fineGrained = { const: false };
  if (reaches("social-auth")) auth.social = { const: false };
  return {
    properties: {
      ...(Object.keys(auth).length ? { auth: { properties: auth } } : {}),
      capabilities: { properties: { requested: { items: { not: { enum: requested } } } } },
    },
  };
}

/** The schema as committed and printed: two-space JSON with a trailing newline. */
export function formatConfigSchema(): string {
  return `${JSON.stringify(buildConfigSchema(), null, 2)}\n`;
}
