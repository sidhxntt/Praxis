import { readFile } from "node:fs/promises";
import express from "express";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

interface RouterLayer {
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: RouterLayer[] };
}

// Express keeps no mount path on a router's layer, so record each use("/path", router)
// before src/app.ts registers its routes.
const mounts = new Map<unknown, string>();
const routerPrototype = express.Router.prototype as { use: (...args: unknown[]) => unknown };
const use = routerPrototype.use;
routerPrototype.use = function (this: unknown, ...args: unknown[]) {
  if (typeof args[0] === "string") for (const handler of args.slice(1).flat()) mounts.set(handler, args[0]);
  return use.apply(this, args);
};

// Built with test doubles: nothing listens or connects (see test/support/app.ts).
const { buildApp } = await import("../support/app.js");
const { app } = buildApp();

/** Every "METHOD /path" Express serves, with :param written as OpenAPI's {param}. */
function registeredRoutes(stack: RouterLayer[], prefix = ""): string[] {
  return stack.flatMap((layer) => {
    if (layer.route) {
      const route = `${prefix}${layer.route.path}`.replace(/[:*](\w+)/g, "{$1}");
      return Object.keys(layer.route.methods)
        .filter((method) => method !== "_all")
        .map((method) => `${method.toUpperCase()} ${route}`);
    }
    const nested = layer.handle?.stack;
    const mount = mounts.get(layer.handle);
    return nested ? registeredRoutes(nested, `${prefix}${mount === "/" ? "" : (mount ?? "")}`) : [];
  });
}

/** Every "METHOD /path" an OpenAPI document describes. */
function describedRoutes(document: { paths?: Record<string, Record<string, unknown>> }): string[] {
  return Object.entries(document.paths ?? {}).flatMap(([route, item]) =>
    Object.keys(item)
      .filter((key) => METHODS.has(key))
      .map((method) => `${method.toUpperCase()} ${route}`),
  );
}

describe("openapi/openapi.yaml", () => {
  it("describes every route the API registers, and nothing else", async () => {
    const document = parse(await readFile(new URL("../../openapi/openapi.yaml", import.meta.url), "utf8"));
    expect(document.openapi).toMatch(/^3\.1\./);
    const routes = registeredRoutes((app as unknown as { router: { stack: RouterLayer[] } }).router.stack);
    expect(routes).toEqual(expect.arrayContaining(["GET /api/v1/health/live", "GET /api/v1/health/ready", "GET /api/v1/health/startup"]));
    // When this fails, add, change or remove the route's operation in openapi/openapi.yaml.
    expect(describedRoutes(document).sort()).toEqual(routes.sort());
  });

  it("puts every path under /api/v1 and documents the error envelope", async () => {
    const document = parse(await readFile(new URL("../../openapi/openapi.yaml", import.meta.url), "utf8"));
    for (const path of Object.keys(document.paths ?? {})) expect(path).toMatch(/^\/api\/v1\/[^/].*[^/]$/);
    const envelope = document.components.schemas.ErrorEnvelope.properties.error;
    expect(envelope.required).toEqual(["status", "code", "message", "requestId"]);
    expect(Object.keys(envelope.properties).sort()).toEqual(["code", "details", "message", "requestId", "status"]);
  });
});
