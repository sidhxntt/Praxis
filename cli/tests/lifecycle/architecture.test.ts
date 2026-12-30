import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ArchitectureRecord, parseArchitectureRecord } from "../../src/foundation";
import { checkOpenApiRoutes, describedOperations, expressRoutes, readProjectFiles } from "../../src/lifecycle/architecture";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { DoctorFinding, formatDoctorReport, runDoctor } from "../../src/lifecycle/doctor";
import { doctorArchitectureStep } from "../../src/verify/steps/static";
import { cleanupScratch, flowConfig, generate, proConfig, VERSION, generateWithoutArchitectureRecord } from "./helpers";

afterEach(cleanupScratch);

/**
 * `praxiflow doctor --architecture` (spec 10.4) on generated projects: the
 * foundation's architecture checks plus the OpenAPI route check, each
 * finding with its file, line, rule and fix.
 */

const doctor = (cwd: string, extra: Partial<Parameters<typeof runDoctor>[0]> = {}) =>
  runDoctor({ cwd, praxisVersion: VERSION, architecture: true, ...extra });

const architecture = (findings: DoctorFinding[]) =>
  findings
    .filter((finding) => finding.code === "architecture")
    .map(({ severity, file, line, rule }) => ({ severity, file, line, rule }));

const expressWithAuth = () => flowConfig({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } });

async function write(project: string, file: string, contents: string): Promise<void> {
  await mkdir(path.dirname(path.join(project, file)), { recursive: true });
  await writeFile(path.join(project, file), contents);
}

async function edit(project: string, file: string, change: (text: string) => string): Promise<void> {
  const target = path.join(project, file);
  await writeFile(target, change(await readFile(target, "utf8")));
}

const ORDERS_ROUTES = [
  'import { Router } from "express";',
  "",
  "export function createOrdersRoutes(): Router {",
  "  const router = Router({ strict: true, caseSensitive: true });",
  "  const verbose = process.env.ORDERS_VERBOSE;",
  "  void verbose;",
  '  router.get("/:orderId", (_request, response) => {',
  "    response.json({});",
  "  });",
  "  return router;",
  "}",
  "",
].join("\n");

describe("praxiflow doctor --architecture", () => {
  it.each([
    ["Express with JWT auth", expressWithAuth()],
    ["Express without auth", flowConfig()],
    ["full-stack Express", flowConfig({
      projectType: "fullstack",
      frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
    })],
  ])("passes on fresh %s output", async (_label, config) => {
    const project = await generate(config);
    const report = await doctor(project);
    expect(report.findings).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("notes a copied function and fails nothing for it: not with --strict, and not verify", async () => {
    const project = await generate(expressWithAuth());
    const clean = "export function clean(value: string): string {\n  const text = value.trim().toLowerCase();\n  if (!text) throw new Error(\"empty\");\n  return text.replace(/[^a-z0-9]+/g, \"-\").replace(/^-|-$/g, \"\");\n}\n";
    await write(project, "src/platform/clean.ts", clean);
    await write(project, "src/modules/auth/clean.ts", clean);
    const report = await doctor(project, { strict: true });
    expect(report.ok).toBe(true);
    expect(architecture(report.findings)).toEqual([{ severity: "info", file: "src/modules/auth/clean.ts", line: 1, rule: "duplicate-function" }]);
    expect(formatDoctorReport(report)).toContain("INFO  [duplicate-function] src/modules/auth/clean.ts:1 ");
    const step = await doctorArchitectureStep.run({ project: { root: project } } as never);
    expect(step).toEqual({ ok: true, findings: [] });
  });

  it("notes a project without an architecture record and checks nothing", async () => {
    const project = await generateWithoutArchitectureRecord(proConfig("python-django", []));
    const report = await doctor(project);
    expect(report.ok).toBe(true);
    expect(report.findings).toContainEqual(expect.objectContaining({ severity: "info", code: "architecture-record-missing" }));
    // Without --architecture, doctor does not mention it.
    expect((await runDoctor({ cwd: project, praxisVersion: VERSION })).findings.map((item) => item.code)).not.toContain("architecture-record-missing");
  });

  it("reports an unmounted module without its entry, test or record entry, and an environment read, at their lines", async () => {
    const project = await generate(expressWithAuth());
    await write(project, "src/modules/orders/routes.ts", ORDERS_ROUTES);
    const report = await doctor(project);
    expect(report.ok).toBe(false);
    expect(architecture(report.findings)).toEqual([
      { severity: "warning", file: "src/modules/orders", line: null, rule: "feature-not-in-record" },
      { severity: "error", file: "src/modules/orders", line: null, rule: "module-public-entry" },
      { severity: "error", file: "src/modules/orders", line: null, rule: "module-test" },
      { severity: "error", file: "src/modules/orders/routes.ts", line: 5, rule: "env-outside-config" },
      { severity: "error", file: "src/modules/orders/routes.ts", line: 7, rule: "module-not-mounted" },
    ]);
    const notMounted = report.findings.find((item) => item.rule === "module-not-mounted")!;
    expect(notMounted.message).toBe("The orders module defines routes (GET /:orderId), but src/http/router.ts does not mount it, so none of them is served.");
    expect(notMounted.fix).toContain('router.use("/orders", createOrdersRouter(deps))');
    for (const finding of report.findings) expect(finding.fix).toBeTruthy();
  });

  it("checks every served route against openapi/openapi.yaml, and every operation against the router", async () => {
    const project = await generate(expressWithAuth());
    await write(project, "src/modules/orders/routes.ts", ORDERS_ROUTES.replace(/.*process\.env.*\n.*void verbose;\n/, ""));
    await write(project, "src/modules/orders/index.ts", 'import type { Router } from "express";\nimport { createOrdersRoutes } from "./routes.js";\n\nexport function createOrdersRouter(_deps: unknown): Router {\n  return createOrdersRoutes();\n}\n');
    await write(project, "src/modules/orders/orders.test.ts", 'import { it } from "vitest";\n\nit("works", () => undefined);\n');
    await edit(project, "src/http/router.ts", (text) => text
      .replace("// @praxis:imports", 'import { createOrdersRouter } from "../modules/orders/index.js";\n// @praxis:imports')
      .replace("  // @praxis:routes", '  router.use("/orders", createOrdersRouter(deps));\n  // @praxis:routes'));
    await edit(project, "praxis.architecture.json", (text) => text.replace('"features": [\n    "auth"\n  ]', '"features": [\n    "auth",\n    "orders"\n  ]'));

    const undocumented = await doctor(project);
    expect(architecture(undocumented.findings)).toEqual([
      { severity: "error", file: "src/modules/orders/routes.ts", line: 5, rule: "openapi-route-undocumented" },
    ]);
    expect(undocumented.findings.find((item) => item.code === "architecture")!.message).toBe("GET /api/v1/orders/{orderId} is served, but openapi/openapi.yaml does not describe it.");

    // Described with a path parameter, it matches; an operation nothing serves does not.
    await edit(project, "openapi/openapi.yaml", (text) => text.replace(
      "  # @praxis:openapi-paths",
      [
        "  /api/v1/orders/{orderId}:",
        "    get:",
        "      responses:",
        '        "200":',
        "          description: The order.",
        "    delete:",
        "      responses:",
        '        "204":',
        "          description: Deleted.",
        "  # @praxis:openapi-paths",
      ].join("\n"),
    ));
    const unserved = await doctor(project);
    const yaml = (await readFile(path.join(project, "openapi/openapi.yaml"), "utf8")).split("\n");
    expect(architecture(unserved.findings)).toEqual([
      { severity: "error", file: "openapi/openapi.yaml", line: yaml.indexOf("    delete:") + 1, rule: "openapi-route-unserved" },
    ]);
    expect(unserved.findings.find((item) => item.code === "architecture")!.message).toBe("openapi/openapi.yaml describes DELETE /api/v1/orders/{orderId}, but no route serves it.");
  });

  it("reports a removed anchor, and a file outside every layer as a warning", async () => {
    const project = await generate(flowConfig());
    await edit(project, "src/http/router.ts", (text) => text.replace("// @praxis:imports\n", ""));
    await write(project, "src/utils/strings.ts", "export const upper = (value: string) => value.toUpperCase();\n");
    const report = await doctor(project);
    expect(architecture(report.findings)).toEqual([
      { severity: "error", file: "src/http/router.ts", line: null, rule: "missing-anchor" },
      { severity: "warning", file: "src/utils/strings.ts", line: null, rule: "outside-layers" },
    ]);
    expect(report.ok).toBe(false);
    // The warning alone passes, unless --strict.
    await edit(project, "src/http/router.ts", (text) => `${text}\n// @praxis:imports\n`);
    expect((await doctor(project)).ok).toBe(true);
    expect((await doctor(project, { strict: true })).ok).toBe(false);
  });

  it("reports an unreadable record as an error", async () => {
    const project = await generate(flowConfig());
    await edit(project, "praxis.architecture.json", (text) => text.replace('"stack": "express"', '"stack": "rails"'));
    const report = await doctor(project);
    expect(report.ok).toBe(false);
    expect(report.findings).toContainEqual(expect.objectContaining({ severity: "error", code: "architecture-record-invalid", file: "praxis.architecture.json" }));
  });

  it("is a flag of praxiflow doctor: rule and location first in the text, file, line, rule and fix in --json, exit code 1", async () => {
    const project = await generate(flowConfig());
    await write(project, "src/platform/flags.ts", "export const debug = process.env.DEBUG === \"1\";\n");
    const output: string[] = [];
    const io = { write: (text: string) => output.push(text), cwd: project, praxisVersion: VERSION };
    // Without the flag, doctor does not look at the code.
    expect(await runLifecycleCommand("doctor", [], io)).toBe(0);
    expect(await runLifecycleCommand("doctor", ["--architecture"], io)).toBe(1);
    expect(output[1]).toContain("ERROR [env-outside-config] src/platform/flags.ts:1 src/platform/flags.ts reads the environment; only src/config/**, src/server.ts may.");
    expect(output[1]).toMatch(/^FAILED: 1 error, 0 warnings, 0 notes\.$/m);
    expect(await runLifecycleCommand("doctor", ["--architecture", "--json"], io)).toBe(1);
    const report = JSON.parse(output[2]);
    expect(report.findings).toEqual([{
      severity: "error",
      code: "architecture",
      file: "src/platform/flags.ts",
      line: 1,
      rule: "env-outside-config",
      message: "src/platform/flags.ts reads the environment; only src/config/**, src/server.ts may.",
      fix: "Add the value to the typed config, read it there, and pass it in (as a function argument or through the composition root).",
    }]);
    const help: string[] = [];
    await runLifecycleCommand("doctor", ["--help"], { ...io, write: (text: string) => help.push(text) });
    expect(help[0]).toContain("--architecture");
    expect(formatDoctorReport(await doctor(project))).toContain("[env-outside-config]");
  });
});

describe("the Express route reader", () => {
  async function record(project: string): Promise<ArchitectureRecord> {
    return parseArchitectureRecord(JSON.parse(await readFile(path.join(project, "praxis.architecture.json"), "utf8")));
  }

  it("reads the health routes, the mounted modules and the operations with their lines", async () => {
    const project = await generate(expressWithAuth());
    const files = await readProjectFiles(project);
    expect([...files.keys()].some((file) => file.startsWith("node_modules/"))).toBe(false);
    const { routes, unmounted } = expressRoutes(await record(project), files);
    expect(routes.map((route) => `${route.method.toUpperCase()} ${route.path} ${route.file}`)).toEqual([
      "GET /api/v1/health/live src/http/health.ts",
      "GET /api/v1/health/ready src/http/health.ts",
      "GET /api/v1/health/startup src/http/health.ts",
      "POST /api/v1/auth/register src/modules/auth/routes.ts",
      "POST /api/v1/auth/login src/modules/auth/routes.ts",
      "POST /api/v1/auth/token/refresh src/modules/auth/routes.ts",
      "POST /api/v1/auth/token/revoke src/modules/auth/routes.ts",
      "GET /api/v1/me src/modules/auth/routes.ts",
    ]);
    expect(unmounted.size).toBe(0);
    const yaml = files.get("openapi/openapi.yaml")!;
    const operations = describedOperations("openapi/openapi.yaml", yaml);
    expect(operations.map((item) => `${item.method} ${item.path}`)).toEqual([
      "get /api/v1/health/live", "get /api/v1/health/ready", "get /api/v1/health/startup",
      "post /api/v1/auth/register", "post /api/v1/auth/login", "post /api/v1/auth/token/refresh", "post /api/v1/auth/token/revoke",
      "get /api/v1/me",
    ]);
    const lines = yaml.split("\n");
    for (const operation of operations) expect(lines[operation.line! - 1].trim()).toBe(`${operation.method}:`);
  });

  it("serves an http-layer router's root path as written: the realtime rooms beside /api/v1", async () => {
    const project = await generate(flowConfig({
      backend: {
        framework: "express", database: "postgres", auth: "none", cache: "redis",
        server: { requested: ["realtime"], infrastructure: { kubernetes: false, terraform: null } },
      },
    } as never));
    const files = await readProjectFiles(project);
    const { routes } = expressRoutes(await record(project), files);
    expect(routes.map((route) => `${route.method.toUpperCase()} ${route.path} ${route.file}`)).toContain("GET /ws/v1/rooms/{room} src/http/realtime.ts");
    expect(checkOpenApiRoutes(await record(project), files)).toEqual([]);
  });

  it("reads a router the app mounts at its root with its absolute path (prometheus's GET /metrics)", async () => {
    const project = await generate(expressWithAuth());
    const current = await record(project);
    const files = await readProjectFiles(project);
    files.set("src/http/middleware/metrics.ts", 'export const METRICS_PATH = "/metrics";\nrouter.get(METRICS_PATH, async (_request, response) => { response.end(); });\n');
    expect(expressRoutes(current, files).routes.map((route) => `${route.method} ${route.path}`)).toContain("get /metrics");
    expect(checkOpenApiRoutes(current, files)).toEqual([expect.objectContaining({ rule: "openapi-route-undocumented", file: "src/http/middleware/metrics.ts" })]);
    const yaml = files.get("openapi/openapi.yaml")!;
    files.set("openapi/openapi.yaml", yaml.replace("  # @praxis:openapi-paths", "  /metrics:\n    get:\n      responses:\n        \"200\":\n          description: Metrics.\n  # @praxis:openapi-paths"));
    expect(checkOpenApiRoutes(current, files)).toEqual([]);
  });

  it("ignores routes in comments and tests, and applies only to Express and Gin", async () => {
    const project = await generate(expressWithAuth());
    const current = await record(project);
    const files = await readProjectFiles(project);
    files.set("src/modules/auth/routes.ts", `${files.get("src/modules/auth/routes.ts")}\n// router.get("/commented", handler);\n/* router.post("/also", handler); */\n`);
    files.set("src/modules/auth/extra.test.ts", 'router.get("/only-in-a-test", handler);\n');
    expect(checkOpenApiRoutes(current, files)).toEqual([]);
    expect(checkOpenApiRoutes({ ...current, stack: "django" } as ArchitectureRecord, new Map())).toEqual([]);
    files.delete("openapi/openapi.yaml");
    expect(checkOpenApiRoutes(current, files)).toEqual([expect.objectContaining({ file: "openapi/openapi.yaml", rule: "openapi-route-unserved", line: null })]);
  });
});
