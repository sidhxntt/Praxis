import { readFile } from "node:fs/promises";
import express from "express";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

// Express keeps no mount path on a router's layer, so record each router.use("/path", router)
// before src/server.js registers its routes.
const mounts = new Map();
const use = express.Router.prototype.use;
express.Router.prototype.use = function (...args) {
  if (typeof args[0] === "string") for (const handler of args.slice(1).flat()) mounts.set(handler, args[0]);
  return use.apply(this, args);
};

// Import the app without listening or connecting to services (see src/server.js).
process.env.START_SERVER = "false";
const { app } = await import("../src/server.js");

/** Every "METHOD /path" Express serves, with :param written as OpenAPI's {param}. */
function registeredRoutes(stack, prefix = "") {
  return stack.flatMap((layer) => {
    if (layer.route) {
      const route = `${prefix}${layer.route.path}`.replace(/[:*](\w+)/g, "{$1}");
      return Object.keys(layer.route.methods).map((method) => `${method.toUpperCase()} ${route}`);
    }
    const nested = layer.handle?.stack;
    return nested ? registeredRoutes(nested, `${prefix}${mounts.get(layer.handle) ?? ""}`) : [];
  });
}

/** Every "METHOD /path" an OpenAPI document describes. */
function describedRoutes(document) {
  return Object.entries(document.paths ?? {}).flatMap(([route, item]) =>
    Object.keys(item).filter((key) => METHODS.has(key)).map((method) => `${method.toUpperCase()} ${route}`));
}

describe("openapi/openapi.yaml", () => {
  it("describes every route the server registers, and nothing else", async () => {
    const document = parse(await readFile(new URL("../openapi/openapi.yaml", import.meta.url), "utf8"));
    expect(document.openapi).toMatch(/^3\.1\./);
    const routes = registeredRoutes(app.router.stack);
    expect(routes).toContain("GET /health");
    // When this fails, add, change or remove the route's operation in openapi/openapi.yaml.
    expect(describedRoutes(document).sort()).toEqual(routes.sort());
  });
});
