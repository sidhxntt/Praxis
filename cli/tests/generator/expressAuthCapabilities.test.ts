import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeConfig } from "../../src/config/normalize";
import { validateConfig } from "../../src/config/schema";
import { resolveModules } from "../../src/config/resolver";
import { parseDocument } from "../../src/lifecycle/client/openapi";
import { cleanupScratch, generate } from "../lifecycle/helpers";

afterEach(cleanupScratch);

const openApiSchema = (await readFile(path.join(__dirname, "fixtures/openapi-3.1.schema.json"), "utf8"))
  .replaceAll('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"');
const validateOpenApi = new Ajv2020({ strict: false, validateFormats: false, allErrors: true }).compile(JSON.parse(openApiSchema));

/** A version 4 Express backend with the given auth options. */
function express(auth: { provider: "jwt" | "none"; social?: boolean; fineGrained?: boolean }, extra: Record<string, unknown> = {}) {
  return validateConfig({
    schemaVersion: 4,
    name: "app",
    shape: "backend",
    packageManager: "npm",
    backend: {
      architecture: "server",
      stack: "express",
      auth: { social: false, fineGrained: false, ...auth },
      capabilities: { requested: [] },
      infrastructure: { kubernetes: false, terraform: null },
      ...extra,
    },
  });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

const SOCIAL_FILES = [
  "src/config/social.ts",
  "src/platform/oauth.ts",
  "src/modules/social/index.ts",
  "src/modules/social/routes.ts",
  "src/modules/social/service.ts",
  "src/modules/social/social.test.ts",
  "test/integration/social.test.ts",
  "test/unit/social-config.test.ts",
  "test/unit/oauth.test.ts",
];
const FINE_GRAINED_FILES = [
  "src/http/policy.ts",
  "src/http/middleware/authorize.ts",
  "src/modules/roles/index.ts",
  "src/modules/roles/repository.ts",
  "src/modules/roles/roles.test.ts",
  "prisma/migrations/20261222000100_user_roles/migration.sql",
  "test/integration/roles.test.ts",
];

describe("social sign-in and fine-grained permissions on Express", () => {
  it("keep both options through the engine view, and compose their modules", () => {
    const view = express({ provider: "jwt", social: true, fineGrained: true });
    expect(normalizeConfig(view).config.backend).toMatchObject({ auth: { provider: "jwt", social: true, fineGrained: true } });
    expect(resolveModules(view)).toEqual([
      "server.express", "auth.self-hosted", "pro.capability.social-auth", "pro.capability.fine-grained-auth", "infra.compose", "foundation.core",
    ]);
    // Without them the view is the 1.x shape it always was.
    expect((express({ provider: "jwt" }) as { backend?: { server?: unknown } }).backend?.server).toBeUndefined();
  });

  it("write the modules, the policy, the migration, pinned packages, env and OpenAPI for both", async () => {
    const project = await generate(express({ provider: "jwt", social: true, fineGrained: true }));
    for (const file of [...SOCIAL_FILES, ...FINE_GRAINED_FILES]) expect(existsSync(path.join(project, file)), file).toBe(true);

    const manifest = JSON.parse(await read(project, "package.json")) as { dependencies: Record<string, string> };
    expect(manifest.dependencies).toMatchObject({ oauth4webapi: "3.8.9", "@casl/ability": "7.1.4" });
    for (const version of Object.values(manifest.dependencies)) expect(version).toMatch(/^\d+\.\d+\.\d+$/);

    const env = await read(project, ".env.example");
    for (const key of ["SESSION_SECRET=", "OAUTH_GITHUB_CLIENT_ID=", "OAUTH_GITHUB_CLIENT_SECRET=", "OAUTH_GOOGLE_CLIENT_ID=", "OAUTH_GOOGLE_CLIENT_SECRET="]) {
      expect(env).toContain(`\n${key}`);
    }
    expect(env).toContain("OAUTH_GITHUB_CALLBACK_URL=http://localhost:4000/api/v1/auth/social/github/callback");
    // The Django and Gin .env.example (port 8080) is not written beside it.
    expect(env).not.toContain("8080");
    expect(env).toContain("DATABASE_URL=");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const document = parseDocument(await read(project, "openapi/openapi.yaml"), "openapi/openapi.yaml") as any;
    expect(validateOpenApi(document), JSON.stringify(validateOpenApi.errors?.slice(0, 3))).toBe(true);
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining([
      "/api/v1/auth/social/{provider}",
      "/api/v1/auth/social/{provider}/callback",
      "/api/v1/admin",
      "/api/v1/users/{userId}/roles",
      "/api/v1/users/{userId}/roles/{role}",
    ]));
    expect(Object.keys(document.components.parameters)).toEqual(expect.arrayContaining(["SocialProvider", "RoleUserId", "RoleName", "IdempotencyKey"]));

    const schema = await read(project, "prisma/schema.prisma");
    expect(schema).toContain("model UserRole {");
    expect(schema).toContain("  roles        UserRole[]");
    const router = await read(project, "src/http/router.ts");
    expect(router).toContain("router.use(createSocialRouter(deps));");
    expect(router).toContain("router.use(createRolesRouter(deps));");
    const config = await read(project, "src/config/index.ts");
    expect(config).toContain('import { readSocialConfig, type SocialConfig } from "./social.js";');
    expect(config).toContain("social: SocialConfig;");
    expect(await read(project, "src/modules/social/index.ts")).toContain('userAgent: "app-api"');
  });

  it("compose social sign-in without JWT accounts, and each option without the other", async () => {
    const social = await generate(express({ provider: "none", social: true }));
    for (const file of SOCIAL_FILES) expect(existsSync(path.join(social, file)), file).toBe(true);
    for (const file of [...FINE_GRAINED_FILES, "src/modules/auth/index.ts"]) expect(existsSync(path.join(social, file)), file).toBe(false);

    const fineGrained = await generate(express({ provider: "jwt", fineGrained: true }));
    for (const file of FINE_GRAINED_FILES) expect(existsSync(path.join(fineGrained, file)), file).toBe(true);
    for (const file of SOCIAL_FILES) expect(existsSync(path.join(fineGrained, file)), file).toBe(false);
    expect(await read(fineGrained, ".env.example")).not.toContain("SESSION_SECRET");
  });

  it("give Kubernetes the session secret and optional provider credentials", async () => {
    const project = await generate(express({ provider: "jwt", social: true }, { infrastructure: { kubernetes: true, terraform: null } }));
    const deployment = await read(project, "k8s/base/deployment.yaml");
    expect(deployment).toContain("            - name: SESSION_SECRET\n              valueFrom:\n                secretKeyRef:\n                  name: praxis-secrets\n                  key: session-secret\n");
    for (const name of ["OAUTH_GITHUB_CLIENT_ID", "OAUTH_GITHUB_CLIENT_SECRET", "OAUTH_GITHUB_CALLBACK_URL", "OAUTH_GOOGLE_CLIENT_ID", "OAUTH_GOOGLE_CLIENT_SECRET", "OAUTH_GOOGLE_CALLBACK_URL"]) {
      const key = name.toLowerCase().replace(/_/g, "-");
      expect(deployment).toContain(`            - name: ${name}\n              valueFrom: { secretKeyRef: { name: praxis-secrets, key: ${key}, optional: true } }\n`);
    }
    expect(await read(project, "k8s/README.md")).toContain("`database-url`, `jwt-signing-key` and `session-secret`");
  });

  it("leave Gin and Django on their own templates", async () => {
    for (const stack of ["go-gin", "python-django"] as const) {
      const project = await generate(validateConfig({
        schemaVersion: 3,
        name: "app",
        projectType: "pro-backend",
        pro: { stack, requestedCapabilities: ["social-auth", "fine-grained-auth"], resolvedCapabilities: ["jwt-auth", "social-auth", "fine-grained-auth"] },
      }));
      expect(existsSync(path.join(project, "src")), stack).toBe(false);
      expect(await read(project, ".env.example")).toContain("OAUTH_GITHUB_CALLBACK_URL=http://localhost:8080/api/v1/auth/social/github/callback");
    }
  });
});
