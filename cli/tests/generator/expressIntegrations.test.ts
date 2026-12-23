import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseConfigV4, type ServerStack } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/*
 * The integration capabilities on Express (spec 7.3): object-storage, search,
 * realtime, kafka and feature-flags. Their Express entries live in the
 * pro.capability.<id> folders, selected by stack "express". The runtime
 * harness (scripts/runtime/verify.mjs, targets express-<capability>,
 * express-integrations and compose-express-integrations) runs each spec
 * against real services; these tests pin what each writes.
 */

const INTEGRATIONS = ["object-storage", "search", "realtime", "kafka", "feature-flags"] as const;

let root: string;
const projects: Record<string, string> = {};

async function generate(name: string, stack: ServerStack, requested: readonly string[], shape: "backend" | "fullstack" = "backend"): Promise<string> {
  const config = parseConfigV4({
    schemaVersion: 4,
    name,
    shape,
    ...(stack === "express" ? { packageManager: "npm" } : {}),
    backend: {
      architecture: "server",
      stack,
      auth: { provider: stack === "express" ? "jwt" : "none" },
      capabilities: { requested: [...requested] },
      infrastructure: { kubernetes: false, terraform: null },
    },
    ...(shape === "fullstack" ? { frontend: { framework: "next" } } : {}),
  });
  return generateProject({ ...config, installDependencies: false, initializeGit: false } as never, { cwd: path.join(root, name) });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "praxis-express-integrations-"));
  for (const capability of INTEGRATIONS) projects[capability] = await generate(`api-${capability}`, "express", [capability]);
  projects.all = await generate("api-all", "express", ["redis-cache", ...INTEGRATIONS]);
  projects.plain = await generate("api-plain", "express", []);
  projects.fullstack = await generate("shop", "express", INTEGRATIONS, "fullstack");
  projects.django = await generate("api-django", "django", INTEGRATIONS);
  projects.gin = await generate("api-gin", "gin", INTEGRATIONS);
}, 180_000);

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const ADAPTERS: Record<(typeof INTEGRATIONS)[number], { files: string[]; wiring: string; packages: Record<string, string>; env: string[] }> = {
  "object-storage": {
    files: ["src/config/storage.ts", "src/platform/storage.ts", "test/unit/storage.test.ts", "test/integration/storage.test.ts"],
    wiring: 'readinessChecks.push({ name: "storage", check: () => storage.check() });',
    packages: { "@aws-sdk/client-s3": "3.1195.0", "@aws-sdk/s3-request-presigner": "3.1195.0" },
    env: ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY", "S3_PRESIGN_TTL_SECONDS", "S3_REQUEST_TIMEOUT_MS"],
  },
  search: {
    files: ["src/config/search.ts", "src/platform/search.ts", "test/unit/search.test.ts", "test/integration/search.test.ts"],
    wiring: 'readinessChecks.push({ name: "search", check: () => search.check() });',
    packages: { "@elastic/elasticsearch": "9.5.1" },
    env: ["ELASTICSEARCH_URL", "ELASTICSEARCH_API_KEY", "ELASTICSEARCH_REQUEST_TIMEOUT_MS"],
  },
  realtime: {
    files: ["src/config/realtime.ts", "src/platform/realtime.ts", "src/http/realtime.ts", "test/unit/realtime.test.ts", "test/integration/realtime.test.ts"],
    wiring: 'readinessChecks.push({ name: "realtime", check: () => realtimeBroker.check() });',
    packages: { ws: "8.23.4" },
    env: ["WEBSOCKET_ORIGINS"],
  },
  kafka: {
    files: ["src/config/kafka.ts", "src/platform/events.ts", "test/unit/events.test.ts", "test/integration/events.test.ts"],
    wiring: 'readinessChecks.push({ name: "events", check: () => events.check() });',
    packages: { "@platformatic/kafka": "2.23.0" },
    env: ["KAFKA_BROKERS", "KAFKA_TOPIC", "KAFKA_GROUP_ID", "KAFKA_CLIENT_ID", "KAFKA_USERNAME", "KAFKA_PASSWORD", "KAFKA_TLS", "KAFKA_TIMEOUT_MS"],
  },
  "feature-flags": {
    files: ["src/config/flags.ts", "src/platform/flags.ts", "test/unit/flags.test.ts"],
    wiring: "const flags = lifecycle.register(createFlags(config.flags, logger, SERVICE_NAME));",
    packages: { "@openfeature/server-sdk": "1.23.0", "@openfeature/core": "1.12.0" },
    env: ["FEATURE_FLAGS"],
  },
};

describe("Express integration capabilities", () => {
  it.each(INTEGRATIONS)("%s writes its adapter, config, tests, pins and variables, and registers with the lifecycle", async (capability) => {
    const project = projects[capability]!;
    const expected = ADAPTERS[capability];
    for (const file of expected.files) expect(existsSync(path.join(project, file)), file).toBe(true);
    const server = await read(project, "src/server.ts");
    expect(server).toContain(expected.wiring);
    expect(server.indexOf(expected.wiring)).toBeLessThan(server.indexOf("// @praxis:platform"));
    const packageJson = JSON.parse(await read(project, "package.json"));
    for (const [name, version] of Object.entries(expected.packages)) expect(packageJson.dependencies[name], name).toBe(version);
    const example = await read(project, ".env.example");
    for (const key of expected.env) expect(example, key).toMatch(new RegExp(`^${key}=`, "m"));
    const config = await read(project, "src/config/index.ts");
    expect(config).toContain(`./${path.basename(expected.files[0]!, ".ts")}.js`);
    expect(await read(project, "README.md")).toMatch(new RegExp(`\\| \`${expected.env[0]}\``));
    // Nothing of another integration capability leaks in.
    for (const other of INTEGRATIONS.filter((item) => item !== capability)) {
      expect(existsSync(path.join(project, ADAPTERS[other].files[1]!)), `${other} in ${capability}`).toBe(false);
    }
  });

  it("pins every dependency exactly", async () => {
    const packageJson = JSON.parse(await read(projects.all!, "package.json"));
    for (const [name, version] of Object.entries({ ...packageJson.dependencies, ...packageJson.devDependencies })) {
      expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(packageJson.devDependencies["@types/ws"]).toBe("8.18.2");
  });

  it("leaves a project without them as it was", async () => {
    const server = await read(projects.plain!, "src/server.ts");
    for (const adapter of Object.values(ADAPTERS)) expect(server).not.toContain(adapter.wiring);
    expect(await read(projects.plain!, ".env.example")).not.toMatch(/^(S3_|ELASTICSEARCH_|KAFKA_|WEBSOCKET_|FEATURE_FLAGS)/m);
  });

  it("adds the backing services to Compose on loopback ports, with health checks, and the API waits for them", async () => {
    const compose = parseYaml(await read(projects.all!, "docker-compose.yml")) as {
      services: Record<string, { image?: string; ports?: string[]; healthcheck?: unknown; environment?: Record<string, string>; depends_on?: Record<string, { condition: string }> }>;
    };
    for (const service of ["object-storage", "elasticsearch", "redpanda", "redis"]) {
      const definition = compose.services[service]!;
      expect(definition.image, service).toMatch(/:[^:]*\d[^:]*$/);
      expect(definition.healthcheck, service).toBeDefined();
      for (const port of definition.ports ?? []) expect(port, service).toMatch(/^127\.0\.0\.1:/);
    }
    // Topics are created explicitly, as on clusters that disable auto-creation.
    expect(compose.services["kafka-init"]!.image).toBe(compose.services.redpanda!.image);
    const api = compose.services.api!;
    expect(api.depends_on).toMatchObject({
      "object-storage": { condition: "service_healthy" },
      elasticsearch: { condition: "service_healthy" },
      "kafka-init": { condition: "service_completed_successfully" },
      redis: { condition: "service_healthy" },
    });
    expect(api.environment).toMatchObject({ S3_ENDPOINT: "http://object-storage:7070", ELASTICSEARCH_URL: "http://elasticsearch:9200", KAFKA_BROKERS: "redpanda:9092" });
    // The Express API runs the production image in Compose, where a *_SECRET_KEY needs 32+ characters.
    expect(api.environment!.S3_SECRET_KEY!.length).toBeGreaterThanOrEqual(32);
    expect((compose.services["object-storage"]!.environment as Record<string, string>).ROOT_SECRET_KEY).toBe(api.environment!.S3_SECRET_KEY);
  });

  it("starts the services in CI for the integration tests, in both workflow layouts", async () => {
    for (const [project, file] of [[projects.all!, ".github/workflows/ci.yml"], [projects.fullstack!, ".github/workflows/backend.yml"]] as const) {
      const workflow = await read(project, file);
      expect(workflow, file).toContain("image: docker.elastic.co/elasticsearch/elasticsearch:9.5.0");
      expect(workflow, file).toContain("versity/versitygw:v1.12.0");
      expect(workflow, file).toContain("docker.redpanda.com/redpandadata/redpanda:v25.3.6");
      expect(workflow, file).toMatch(/S3_ENDPOINT: http:\/\/localhost:7070\n/);
      expect(workflow, file).toMatch(/ELASTICSEARCH_URL: http:\/\/localhost:9200\n/);
      expect(workflow, file).toMatch(/KAFKA_BROKERS: localhost:19092\n/);
      expect(workflow.indexOf("Start the Kafka broker")).toBeLessThan(workflow.indexOf("- name: Integration tests (PostgreSQL)"));
      const parsed = parseYaml(workflow) as { jobs: Record<string, { services?: Record<string, unknown> }> };
      expect(Object.keys(parsed.jobs.check!.services!)).toEqual(["redis", "elasticsearch", "postgres"]);
    }
  });

  it("documents the WebSocket rooms in OpenAPI and serves their plain-HTTP route, which the contract test sees", async () => {
    const document = parseYaml(await read(projects.realtime!, "openapi/openapi.yaml")) as { paths: Record<string, { get?: { operationId: string; responses: Record<string, unknown> } }> };
    expect(document.paths["/ws/v1/rooms/{room}"]!.get!.operationId).toBe("joinRoom");
    expect(Object.keys(document.paths["/ws/v1/rooms/{room}"]!.get!.responses)).toEqual(["101", "400", "403", "426", "503"]);
    const contract = await read(projects.realtime!, "test/contract/openapi.test.ts");
    expect(contract).toContain("app.use(createRealtimeRouter());");
    expect(contract).toContain('delete document.paths["/ws/v1/rooms/{room}"];');
    const server = await read(projects.realtime!, "src/server.ts");
    expect(server).toContain("middleware.push(createRealtimeRouter());");
    // Sockets close before the HTTP drain: an open one would hold it until its deadline.
    expect(server).toContain('shutdownSteps.unshift({ name: "realtime", run: () => realtime.close() });');
  });

  it("names a full-stack frontend's dev origin in WEBSOCKET_ORIGINS", async () => {
    expect(await read(path.join(projects.fullstack!, "backend"), ".env.example")).toMatch(/^WEBSOCKET_ORIGINS=localhost:3000$/m);
    expect(await read(projects.realtime!, ".env.example")).toMatch(/^WEBSOCKET_ORIGINS=$/m);
  });

  it("runs the Kafka client under tsx's ES module hook only, where the dev server and the shutdown test use tsx", async () => {
    const packageJson = JSON.parse(await read(projects.kafka!, "package.json"));
    expect(packageJson.scripts.dev).toBe("node --watch --import tsx/esm src/server.ts");
    expect(await read(projects.kafka!, "test/integration/shutdown.test.ts")).toContain('["--import", "tsx/esm", "src/server.ts"]');
    expect(JSON.parse(await read(projects.search!, "package.json")).scripts.dev).toBe("tsx watch src/server.ts");
  });

  it("keeps Django to its own entries (Gin has the same settings since its restructure)", async () => {
    for (const stack of ["django"] as const) {
      const project = projects[stack]!;
      const example = await read(project, ".env.example");
      expect(example, stack).toMatch(/^S3_SECRET_KEY=$/m);
      expect(example, stack).toMatch(/^WEBSOCKET_ORIGINS=localhost:8080,localhost:3000$/m);
      expect(example, stack).not.toMatch(/^(S3_PRESIGN_TTL_SECONDS|ELASTICSEARCH_API_KEY|KAFKA_TIMEOUT_MS)=/m);
      expect(existsSync(path.join(project, "src/platform/storage.ts")), stack).toBe(false);
      expect(await read(project, "docker-compose.yml"), stack).toContain("S3_SECRET_KEY: local-development-only-secret\n");
    }
  });
});
