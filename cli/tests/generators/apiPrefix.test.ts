import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ARCHITECTURE_RECORD_FILE, serializeArchitectureRecord } from "../../src/foundation";
import { withApiPrefix } from "../../src/foundation/model";
import { generateEndpoint, generateResource, GeneratorError } from "../../src/generators";
import { parseEndpoint } from "../../src/generators/endpoint";
import { runArchitectureCheck } from "../../src/lifecycle/architecture";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runExplain } from "../../src/lifecycle/explain";
import { runSync } from "../../src/lifecycle/sync";
import { fakeProject, removeTemporaryRoots } from "../verify/helpers";
import { capabilitySpecs } from "../../src/verify/capabilitySpecs";
import { runCapabilitySpecs } from "../../src/verify/probes";
import { loadVerifyProject } from "../../src/verify/project";
import { runtimeTarget } from "../../src/verify/steps/runtime";
import type { VerifyContext } from "../../src/verify/types";
import { generate, proConfig } from "../lifecycle/helpers";
import { cleanupScratch, expressProject, NOW, snapshot, stubPrisma, VERSION } from "./helpers";

/**
 * An API whose routes are not under /api/v1: the record's apiPrefix. The
 * generators write routes, contract and tests under it and the checks read
 * routes with it. Without the field nothing changes; the generators' own
 * tests and determinism.mjs hold that.
 */

afterAll(async () => {
  removeTemporaryRoots();
  await cleanupScratch();
});

/** The project with its own code moved to `prefix`, as an adopted API's is, and the record saying so. */
async function served(project: string, prefix: string): Promise<string> {
  for (const file of Object.keys(await snapshot(project))) {
    if (!/\.(ts|go|py|ya?ml)$/.test(file)) continue;
    const text = await readFile(path.join(project, file), "utf8");
    const moved = withApiPrefix(text, prefix);
    if (moved !== text) await writeFile(path.join(project, file), moved);
  }
  const record = JSON.parse(await readFile(path.join(project, ARCHITECTURE_RECORD_FILE), "utf8"));
  await writeFile(path.join(project, ARCHITECTURE_RECORD_FILE), serializeArchitectureRecord({ ...record, apiPrefix: prefix }));
  return project;
}

const python = { format: async () => undefined, schema: async () => undefined };
const STACKS = {
  express: { create: () => expressProject(), feature: "src/modules/orders", contract: "openapi/openapi.yaml" },
  gin: { create: () => generate(proConfig("go-gin", [])), feature: "internal/modules/orders", contract: "openapi/openapi.yaml" },
  django: { create: () => generate(proConfig("python-django", [])), feature: "modules/orders", contract: null },
};

describe.each(Object.entries(STACKS))("the generators on %s", (stack, { create, feature, contract }) => {
  it.each(["/api", ""])('write a resource and an endpoint under "%s"', async (prefix) => {
    const project = await served(await create(), prefix);
    const options = { cwd: project, now: NOW, prisma: stubPrisma(), python, format: async () => true };
    const resource = await generateResource("orders", { ...options, fields: "title:string,price:int" });
    expect(resource.summary.routes).toEqual([`GET ${prefix}/orders`, `POST ${prefix}/orders`, `GET ${prefix}/orders/{id}`, `PATCH ${prefix}/orders/{id}`, `DELETE ${prefix}/orders/{id}`]);
    // The full path, or the part after the prefix, as with the default prefix.
    const endpoint = await generateEndpoint("orders", "POST", `${prefix}/orders/{id}/cancel`, options);
    expect(endpoint.summary.routes).toEqual([`POST ${prefix}/orders/{id}/cancel`]);
    await expect(generateEndpoint("orders", "POST", "/orders/{id}/cancel", options)).rejects.toBeInstanceOf(GeneratorError);

    // Nothing written names the default prefix.
    const files = (await readdir(path.join(project, feature), { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
    expect(files.length).toBeGreaterThan(6);
    for (const entry of files) {
      const text = await readFile(path.join(entry.parentPath, entry.name), "utf8");
      expect(text.includes("api/v1"), entry.name).toBe(false);
    }
    if (contract) {
      const document = await readFile(path.join(project, contract), "utf8");
      for (const route of ["/orders", "/orders/{id}", "/orders/{id}/cancel"]) expect(document).toContain(`\n  ${prefix}${route}:\n`);
      expect(document).not.toContain("/api/v1");
    } else {
      const urls = await readFile(path.join(project, feature, "urls.py"), "utf8");
      expect(urls).toContain(`path("${prefix ? "api/" : ""}orders", `);
      expect(urls).toContain(`path("${prefix ? "api/" : ""}orders/<str:id>/cancel", `);
    }
    // Every route in the code is in the contract and every operation there is served.
    const check = await runArchitectureCheck(project);
    expect(check.findings.filter((finding) => finding.severity === "error"), JSON.stringify(check.findings)).toEqual([]);
  }, 60_000);
});

it.each([["Router()", "Router()"], ["Router({ strict: true })", "Router({ strict: true })"], ["Router({ strict: true, caseSensitive: true })", "Router({ strict: true, caseSensitive: true })"]])("a new Express module matches paths as src/http/router.ts does: %s", async (own, expected) => {
  const project = await expressProject();
  const router = path.join(project, "src/http/router.ts");
  await writeFile(router, (await readFile(router, "utf8")).replace("Router({ strict: true, caseSensitive: true })", own));
  await generateResource("orders", { cwd: project, now: NOW, prisma: stubPrisma(), fields: "title:string" });
  expect(await readFile(path.join(project, "src/modules/orders/routes.ts"), "utf8")).toContain(`const router = ${expected};`);
}, 60_000);

describe("the lifecycle commands on a project with another prefix", () => {
  const options = { praxisVersion: VERSION };

  it("compare it with the foundation under that prefix: its moved routes are no drift", async () => {
    const project = await served(await expressProject({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } }), "/api");
    await runSync({ cwd: project, ...options });
    const doctor = await runDoctor({ cwd: project, ...options });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    // Every file that served /api/v1 is what the foundation has for /api; only the record's own field differs from create's.
    expect((await runDiff({ cwd: project, ...options, stat: true })).entries.map((entry) => entry.path)).toEqual([]);
    const contract = await readFile(path.join(project, "test/contract/openapi.test.ts"), "utf8");
    expect(contract).toContain("/^\\/api\\/[^/].*[^/]$/");
  }, 60_000);

  it("add a module's routes under it", async () => {
    const project = await served(await expressProject(), "/api");
    await runSync({ cwd: project, ...options });
    const added = await addModule("auth.self-hosted", { cwd: project, ...options, install: false });
    expect(added.status).toBe("added");
    const document = await readFile(path.join(project, "openapi/openapi.yaml"), "utf8");
    expect(document).toContain("\n  /api/auth/login:\n");
    expect(document).not.toContain("/api/v1");
    expect((await runArchitectureCheck(project)).findings.filter((finding) => finding.severity === "error")).toEqual([]);
    expect((await runDoctor({ cwd: project, ...options })).findings.filter((finding) => finding.severity === "error")).toEqual([]);
    expect(JSON.parse(await readFile(path.join(project, ARCHITECTURE_RECORD_FILE), "utf8"))).toMatchObject({ apiPrefix: "/api" });
  }, 60_000);
});

describe("a prefix the record does not know", () => {
  const moved = async () => {
    const project = await served(await expressProject(), "/api");
    const file = path.join(project, ARCHITECTURE_RECORD_FILE);
    const { apiPrefix: _, ...record } = JSON.parse(await readFile(file, "utf8"));
    return { project, set: (apiPrefix?: string) => writeFile(file, `${JSON.stringify({ ...record, ...(apiPrefix === undefined ? {} : { apiPrefix }) }, null, 2)}\n`) };
  };

  it("is a warning with the field to set, and an error once the field says something else", async () => {
    const { project, set } = await moved();
    const mismatch = async () => (await runArchitectureCheck(project)).findings.filter((finding) => finding.rule === "api-prefix-mismatch");
    await set();
    expect(await mismatch()).toEqual([expect.objectContaining({
      file: "src/app.ts", line: expect.any(Number), severity: "warning", fix: expect.stringContaining('Set "apiPrefix": "/api" in praxis.architecture.json'),
    })]);
    await set("/v2");
    expect(await mismatch()).toEqual([expect.objectContaining({ severity: "error" })]);
    await set("/api");
    expect(await mismatch()).toEqual([]);
    const explained = await runExplain("src/http/health.ts", { cwd: project, base: project });
    expect(JSON.stringify(explained)).not.toContain("/api/v1");
  }, 60_000);
});

describe("verify with another prefix", () => {
  const context = (record: Record<string, unknown>) =>
    ({ project: loadVerifyProject(fakeProject({ record: { stack: "express", ...record } })), env: {} }) as unknown as VerifyContext;

  it("asks for the health endpoints under it, or exactly the paths runtime names", () => {
    expect(runtimeTarget(context({ apiPrefix: "/api" })).healthPaths).toEqual(["/api/health/live", "/api/health/ready", "/api/health/startup"]);
    expect(runtimeTarget(context({ apiPrefix: "" })).healthPaths[0]).toBe("/health/live");
    expect(runtimeTarget(context({})).healthPaths[0]).toBe("/api/v1/health/live");
    expect(runtimeTarget(context({ apiPrefix: "/api", runtime: { port: 3000, healthPaths: ["/healthz"] } }))).toEqual({ service: "api", port: 3000, healthPaths: ["/healthz"] });
  });

  it("probes the capabilities under it", async () => {
    const paths: string[] = [];
    const http = async (probe: { path?: string }) => { paths.push(probe.path!); return {}; };
    const run = (record: Record<string, unknown>) => runCapabilitySpecs(context(record), ["jwt-auth"], { http } as never, {}, capabilitySpecs());
    await run({ apiPrefix: "/api" });
    expect(paths.length).toBeGreaterThan(0);
    expect(paths.every((item) => item.startsWith("/api/") && !item.startsWith("/api/v1"))).toBe(true);
    paths.length = 0;
    await run({});
    expect(paths.every((item) => item.startsWith("/api/v1/"))).toBe(true);
  });
});

describe("withApiPrefix", () => {
  it.each([
    ['fetch("/api/v1/orders")', 'fetch("/api/orders")', 'fetch("/orders")'],
    ['path("api/v1/orders", x)', 'path("api/orders", x)', 'path("orders", x)'],
    ["mounts it under /api/v1.", "mounts it under /api.", "mounts it under /."],
    ["/api/v10/orders and /my-api/v1x", "/api/v10/orders and /my-api/v1x", "/api/v10/orders and /my-api/v1x"],
  ])("%s", (text, api, root) => {
    expect(withApiPrefix(text, "/api")).toBe(api);
    expect(withApiPrefix(text, "")).toBe(root);
    expect(withApiPrefix(text, "/api/v1")).toBe(text);
  });

  it("lets an endpoint be given with or without the project's prefix", () => {
    expect(parseEndpoint("GET", "/api/orders/stats", "/api").segments).toEqual(["orders", "stats"]);
    expect(parseEndpoint("GET", "/apis/list", "/api").segments).toEqual(["apis", "list"]);
    expect(parseEndpoint("GET", "/orders/stats", "").segments).toEqual(["orders", "stats"]);
    expect(() => parseEndpoint("GET", "/api", "/api")).toThrow(/has no path under \/api/);
  });
});
