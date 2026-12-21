import { z } from "zod";
import {
  CAPABILITIES,
  CLOUD_PROVIDERS,
  REQUESTABLE_CAPABILITIES,
  resolveCapabilities,
  serverlessRefusal,
  SERVERLESS_PLATFORMS,
} from "../config/capabilities";
import {
  BACKEND_DEPLOYMENT_TARGETS,
  configV4Shape,
  FRONTEND_DEPLOYMENT_TARGETS,
  SCHEMA_VERSION_4,
} from "../config/v4";
import { UI_TEMPLATE_FRAMEWORKS } from "../ui/catalog";

type Schema = Record<string, unknown>;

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
    {
      if: { required: ["ui"], properties: { ui: { required: ["mode"], properties: { mode: { const: "template" } } } } },
      then: { properties: { framework: { enum: [...UI_TEMPLATE_FRAMEWORKS] } } },
    },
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
    // dev and prod are always deployed.
    {
      if: { required: ["environments"] },
      then: { properties: { environments: { allOf: [{ contains: { const: "dev" } }, { contains: { const: "prod" } }] } } },
    },
  ];
}

/** The schema as committed and printed: two-space JSON with a trailing newline. */
export function formatConfigSchema(): string {
  return `${JSON.stringify(buildConfigSchema(), null, 2)}\n`;
}
