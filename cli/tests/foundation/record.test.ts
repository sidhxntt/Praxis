import Ajv from "ajv";
import { describe, expect, it } from "vitest";
import {
  ArchitectureInputError,
  architectureRecordJsonSchema,
  buildArchitectureRecord,
  parseArchitectureRecord,
  serializeArchitectureRecord,
  STACK_DESCRIPTORS,
} from "../../src/foundation";
import { adoptedConvex, adoptedSupabase, isAdopted } from "../../src/foundation/adopted";
import { matchesAnyGlob } from "../../src/foundation/glob";
import { adoptedOn } from "../../src/foundation/record";
import { INPUTS, KINDS, recordFor, VERSION } from "./fixtures";

describe("buildArchitectureRecord", () => {
  it("writes the spec 10.1 shape for Express", () => {
    const record = recordFor("express");
    expect(record.architectureVersion).toBe(1);
    expect(record.architecture).toBe("server");
    expect(record.architecture === "server" && record.stack).toBe("express");
    expect(record.$schema).toBe(`https://unpkg.com/praxiflow@${VERSION}/schema/praxis.architecture.schema.json`);
    expect(record.layers.map((layer) => layer.id)).toEqual(["root", "config", "platform", "http", "modules", "jobs", "db", "tests"]);
    const byId = Object.fromEntries(record.layers.map((layer) => [layer.id, layer]));
    expect(byId.config.mayImport).toEqual([]);
    expect(byId.platform.mayImport).toEqual(["config"]);
    expect(byId.http.mayImport).toEqual(["config", "platform"]);
    expect(byId.modules.mayImport).toEqual(["config", "platform", "http", "modules:public"]);
    expect(byId.jobs.mayImport).toEqual(["config", "platform", "modules:public"]);
    expect(record.moduleRules.publicEntry).toBe("index.ts");
    expect(record.moduleRules.internal).toEqual(["repository.ts", "schemas.ts", "errors.ts"]);
    expect(record.contracts).toEqual({
      openapi: "openapi/openapi.yaml",
      database: "prisma/schema.prisma",
      migrations: "prisma/migrations",
    });
    expect(record.anchors["src/server.ts"]).toEqual(["imports", "config", "platform", "middleware", "shutdown", "startup"]);
    expect(record.anchors["src/config/index.ts"]).toEqual(["config-shape", "config", "config-values"]);
    expect(record.anchors["src/http/router.ts"]).toContain("routes");
    expect(record.features).toEqual(["orders", "users"]);
    expect(record.capabilities).toEqual(["redis-cache", "background-jobs", "sentry"]);
    expect(record.commands).toMatchObject({ dev: "npm run dev", test: "npm run test", verify: "npx praxiflow@2.0.0 verify", migrate: "npm run migrate" });
    expect(record.generators).toEqual(["resource", "endpoint", "job", "migration"]);
    expect(record.enforcement).toEqual({
      tool: "dependency-cruiser",
      packages: { "dependency-cruiser": "18.9.1" },
      config: ".dependency-cruiser.cjs",
      command: "npm run lint:architecture",
    });
  });

  it("offers the job generator only with a jobs capability", () => {
    const without = buildArchitectureRecord({ ...INPUTS.express, capabilities: ["sentry"] });
    expect(without.generators).toEqual(["resource", "endpoint", "migration"]);
    expect(without.layers.find((layer) => layer.id === "modules")?.generators).toEqual(["resource", "endpoint"]);
    const scheduled = buildArchitectureRecord({ ...INPUTS.express, capabilities: ["scheduled-jobs"] });
    expect(scheduled.generators).toContain("job");
  });

  it("puts the opentelemetry preload in the composition root, and lets it read the environment, only with that capability", () => {
    const root = (capabilities: string[]) => {
      const record = buildArchitectureRecord({ ...INPUTS.express, capabilities });
      return { paths: record.layers.find((layer) => layer.id === "root")!.paths, envAccess: record.envAccess };
    };
    expect(root(["sentry"])).toEqual({ paths: ["src/server.ts", "src/app.ts", "src/http/router.ts"], envAccess: ["src/config/**", "src/server.ts"] });
    expect(root(["opentelemetry"])).toEqual({
      paths: ["src/server.ts", "src/app.ts", "src/http/router.ts", "src/instrumentation.ts"],
      envAccess: ["src/config/**", "src/server.ts", "src/instrumentation.ts"],
    });
    // Django and Gin start OpenTelemetry in their own composition roots.
    expect(buildArchitectureRecord({ ...INPUTS.gin, capabilities: ["opentelemetry"] }).envAccess).not.toContain("src/instrumentation.ts");
  });

  it("prefixes backend commands in a full-stack project but runs verify from the root", () => {
    const record = recordFor("django");
    expect(record.root).toBe("backend");
    expect(record.frontend).toBe("frontend");
    expect(record.commands.test).toBe("cd backend && pdm run test");
    expect(record.commands.verify).toBe("npx praxiflow@2.0.0 verify");
    expect(record.enforcement.command).toBe("cd backend && pdm run architecture");
  });

  it("uses the package manager for Node commands", () => {
    expect(recordFor("convex").commands.dev).toBe("pnpm run dev");
    expect(buildArchitectureRecord({ ...INPUTS.express, packageManager: "bun" }).commands.lint).toBe("bun run lint");
  });

  it("describes serverless platforms with platform, not stack", () => {
    for (const kind of ["convex", "supabase"] as const) {
      const record = recordFor(kind);
      expect(record.architecture).toBe("serverless");
      expect(record).toHaveProperty("platform", kind);
      expect(record).not.toHaveProperty("stack");
    }
  });

  it("de-duplicates capabilities in their given order and sorts features", () => {
    const record = buildArchitectureRecord({
      ...INPUTS.express,
      capabilities: ["sentry", "redis-cache", "sentry"],
      features: ["users", "orders", "users"],
    });
    expect(record.capabilities).toEqual(["sentry", "redis-cache"]);
    expect(record.features).toEqual(["orders", "users"]);
  });

  it("does not share arrays with the descriptors", () => {
    const record = recordFor("express");
    record.layers[0].paths.push("mutated");
    record.moduleRules.flow[0].push("mutated");
    record.anchors["src/server.ts"].push("mutated");
    const fresh = recordFor("express");
    expect(fresh.layers[0].paths).not.toContain("mutated");
    expect(fresh.moduleRules.flow[0]).not.toContain("mutated");
    expect(STACK_DESCRIPTORS.express.anchors["src/server.ts"]).not.toContain("mutated");
  });

  it.each([
    [{ stack: "express", platform: "convex" }, "not both"],
    [{ stack: undefined, platform: undefined }, "Give a stack"],
    [{ stack: "rust" }, 'Stack "rust"'],
    [{ stack: undefined, platform: "firebase" }, 'Platform "firebase"'],
    [{ praxisVersion: "two" }, "praxisVersion"],
    [{ packageManager: "pip" }, "packageManager"],
    [{ features: ["Orders"] }, 'Feature "Orders"'],
    [{ features: ["order-items"] }, 'Feature "order-items"'],
    [{ capabilities: ["Background Jobs"] }, "Capability"],
  ])("refuses invalid input %j", (override, message) => {
    expect(() => buildArchitectureRecord({ ...INPUTS.express, ...override } as never)).toThrow(ArchitectureInputError);
    expect(() => buildArchitectureRecord({ ...INPUTS.express, ...override } as never)).toThrow(message);
  });
});

describe("stack descriptors", () => {
  it.each(KINDS)("%s: every reference names a declared layer", (kind) => {
    const descriptor = STACK_DESCRIPTORS[kind];
    const ids = descriptor.layers.map((layer) => layer.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const layer of descriptor.layers) {
      for (const target of layer.mayImport) {
        if (target !== "*") expect(ids).toContain(target.replace(/:public$/, ""));
      }
      for (const generator of layer.generators) expect(Object.keys(descriptor.generators)).toContain(generator);
    }
    expect(ids).toContain(descriptor.moduleRules.layer);
    for (const note of descriptor.folderNotes) expect(ids).toContain(note.layer);
  });

  it.each(KINDS)("%s: env access, anchors and the public entry sit inside declared layers", (kind) => {
    const record = recordFor(kind);
    const layerPaths = record.layers.flatMap((layer) => layer.paths);
    for (const file of Object.keys(record.anchors)) {
      // Anchored files are either in a layer or project files (package manifests, the OpenAPI contract).
      if (/\.(ts|py|go)$/.test(file)) expect(matchesAnyGlob(file, layerPaths)).toBe(true);
    }
    const rules = record.moduleRules;
    if (rules.publicEntry) {
      expect(matchesAnyGlob(`${rules.root}/example/${rules.publicEntry}`, record.layers.find((layer) => layer.id === rules.layer)!.paths)).toBe(true);
    }
  });

  it("server stacks share the standard anchors' names (spec 5.5)", () => {
    for (const kind of ["express", "gin"] as const) {
      const anchors = new Set(Object.values(recordFor(kind).anchors).flat());
      for (const name of ["imports", "config", "platform", "startup", "shutdown", "middleware", "routes", "openapi-paths", "openapi-schemas", "openapi-components"]) {
        expect(anchors.has(name), `${kind} ${name}`).toBe(true);
      }
    }
    const django = new Set(Object.values(recordFor("django").anchors).flat());
    for (const name of ["imports", "platform", "startup", "shutdown", "middleware", "routes", "dependencies", "dev-dependencies", "settings"]) {
      expect(django.has(name), `django ${name}`).toBe(true);
    }
  });
});

describe("validation and the JSON Schema", () => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  const validate = ajv.compile(architectureRecordJsonSchema());

  it.each(KINDS)("%s: the built record satisfies the JSON Schema and the parser", (kind) => {
    const record = recordFor(kind);
    const json = JSON.parse(serializeArchitectureRecord(record));
    expect(validate(json), JSON.stringify(validate.errors)).toBe(true);
    expect(parseArchitectureRecord(json)).toEqual(record);
  });

  it("the JSON Schema rejects a record with an unknown field or a wrong version", () => {
    const json = JSON.parse(serializeArchitectureRecord(recordFor("express")));
    expect(validate({ ...json, architectureVersion: 2 })).toBe(false);
    expect(validate({ ...json, extra: true })).toBe(false);
    expect(validate({ ...json, stack: "rust" })).toBe(false);
  });

  it("the parser explains what is wrong", () => {
    const json = JSON.parse(serializeArchitectureRecord(recordFor("express")));
    json.layers[1].mayImport = ["nowhere"];
    json.moduleRules.layer = "features";
    expect(() => parseArchitectureRecord(json)).toThrow(/may import "nowhere", which is not a declared layer/);
    expect(() => parseArchitectureRecord(json)).toThrow(/moduleRules.layer "features"/);
    expect(() => parseArchitectureRecord({ ...json, layers: [...json.layers, json.layers[0]] })).toThrow(/declared twice/);
    expect(() => parseArchitectureRecord({ ...json, anchors: { "../outside.ts": ["imports"] } })).toThrow(/Anchor file "..\/outside.ts" must be a relative POSIX path/);
  });

  it("accepts runtime on a server record, the section verify reads, and checks it", () => {
    const express = recordFor("express");
    const runtime = { healthPaths: ["/healthz"], port: 3000, service: "web" };
    const parsed = parseArchitectureRecord({ ...express, runtime });
    expect(parsed).toMatchObject({ runtime });
    expect(serializeArchitectureRecord(parsed)).toContain('"runtime": {\n    "service": "web",\n    "port": 3000,\n    "healthPaths": [\n      "/healthz"\n    ]\n  },\n  "anchors"');
    expect(validate({ ...express, runtime })).toBe(true);
    expect(parseArchitectureRecord({ ...express, runtime: {} })).toMatchObject({ runtime: {} });
    for (const [wrong, message] of [
      [{ port: 0 }, /runtime\.port/],
      [{ port: "3000" }, /runtime\.port/],
      [{ service: "my api" }, /runtime\.service: must be the name of a service/],
      [{ healthPaths: [] }, /runtime\.healthPaths/],
      [{ healthPaths: ["healthz"] }, /runtime\.healthPaths\.0: must be a path that starts with "\/"/],
      [{ host: "x" }, /runtime.*host/s],
    ] as const) {
      expect(() => parseArchitectureRecord({ ...express, runtime: wrong }), JSON.stringify(wrong)).toThrow(message);
      expect(validate({ ...express, runtime: wrong }), JSON.stringify(wrong)).toBe(false);
    }
    // A platform's local stack is not reached this way.
    expect(() => parseArchitectureRecord({ ...recordFor("convex"), runtime })).toThrow(/runtime/);
    // Create never writes it.
    for (const kind of KINDS) expect(recordFor(kind)).not.toHaveProperty("runtime");
  });

  it("accepts apiPrefix on a server record, and checks it", () => {
    const express = recordFor("express");
    for (const apiPrefix of ["/api", "/api/v2", "", "/rest-api/2026.1"]) {
      expect(parseArchitectureRecord({ ...express, apiPrefix })).toMatchObject({ apiPrefix });
      expect(validate({ ...express, apiPrefix })).toBe(true);
    }
    for (const apiPrefix of ["api", "/api/", "/", "/api v1", "/api?x", "/{tenant}", 1]) {
      expect(() => parseArchitectureRecord({ ...express, apiPrefix }), String(apiPrefix)).toThrow(/apiPrefix/);
      expect(validate({ ...express, apiPrefix }), String(apiPrefix)).toBe(false);
    }
    expect(() => parseArchitectureRecord({ ...recordFor("supabase"), apiPrefix: "/api" })).toThrow(/apiPrefix/);
    for (const kind of KINDS) expect(recordFor(kind)).not.toHaveProperty("apiPrefix");
  });

  describe("adopted, what a project had when it was adopted", () => {
    const ADOPTED = {
      supabase: { lastMigration: "20250110183000_photos.sql", functions: { "share-card": { verifyJwt: false } } },
      convex: { functions: { "convex/tools.ts": { add: "memberMutation" }, "convex/http.ts": { "POST /hooks/box": "httpAction" } } },
    };
    const supabase = { ...recordFor("supabase"), adopted: ADOPTED.supabase };
    const convex = { ...recordFor("convex"), adopted: ADOPTED.convex };

    it("has the form of its platform, and each reader gets that of its own", () => {
      for (const record of [supabase, convex]) {
        const parsed = parseArchitectureRecord(JSON.parse(JSON.stringify(record)));
        expect(parsed).toMatchObject({ adopted: record.adopted });
        expect(validate(record), JSON.stringify(validate.errors)).toBe(true);
        expect(parseArchitectureRecord(JSON.parse(serializeArchitectureRecord(parsed)))).toEqual(parsed);
      }
      const [onSupabase, onConvex] = [parseArchitectureRecord(supabase), parseArchitectureRecord(convex)];
      expect([adoptedSupabase(onSupabase), adoptedConvex(onSupabase)]).toEqual([ADOPTED.supabase, undefined]);
      expect([adoptedSupabase(onConvex), adoptedConvex(onConvex)]).toEqual([undefined, ADOPTED.convex]);
      expect(isAdopted(onConvex, "convex/tools.ts", "add", "memberMutation")).toBe(true);
      expect(isAdopted(onSupabase, "share-card", "verifyJwt", "false")).toBe(false);
      // A name with a hyphen is one of Supabase's old functions; Convex gives a feature no such name.
      expect(parseArchitectureRecord({ ...supabase, features: ["share-card"] }).features).toEqual(["share-card"]);
      expect(() => parseArchitectureRecord({ ...convex, features: ["share-card"] })).toThrow(/Feature "share-card"/);
    });

    it("is refused in the form of the other platform, with both forms named", () => {
      for (const [record, message] of [
        [{ ...supabase, adopted: ADOPTED.convex }, /adopted: this is what a Convex project has \("functions" by file.*and "platform" is "supabase"\. A Supabase project has "lastMigration"/],
        [{ ...convex, adopted: ADOPTED.supabase }, /adopted: this is what a Supabase project has \("lastMigration".*and "platform" is "convex"\. A Convex project has "functions" by file/],
      ] as const) {
        expect(() => parseArchitectureRecord(record)).toThrow(message);
        // One line, not one for each key that differs.
        let text = "";
        try { parseArchitectureRecord(record); } catch (error) { text = (error as Error).message; }
        expect(text.match(/^- /gm)).toHaveLength(1);
        expect(validate(record)).toBe(false);
      }
      expect(adoptedOn("supabase", convex)).toBeUndefined();
      expect(adoptedOn("convex", supabase)).toBeUndefined();
    });

    it("is checked field by field, and no server project has it", () => {
      expect(() => parseArchitectureRecord({ ...supabase, adopted: { ...ADOPTED.supabase, lastMigration: "photos.sql" } })).toThrow(/adopted\.lastMigration: must be the file name of a migration/);
      expect(() => parseArchitectureRecord({ ...supabase, adopted: { ...ADOPTED.supabase, since: "today" } })).toThrow(/adopted: .*since/);
      expect(() => parseArchitectureRecord({ ...convex, adopted: {} })).toThrow(/adopted\.functions/);
      expect(() => parseArchitectureRecord({ ...convex, adopted: { functions: { "../tools.ts": {} } } })).toThrow(/adopted/);
      for (const adopted of Object.values(ADOPTED)) expect(() => parseArchitectureRecord({ ...recordFor("express"), adopted })).toThrow(/adopted/);
      for (const kind of KINDS) expect(recordFor(kind)).not.toHaveProperty("adopted");
    });
  });

  it("refuses a root or frontend folder outside the project", () => {
    const json = JSON.parse(serializeArchitectureRecord(recordFor("django")));
    for (const outside of ["../escaped", "backend/../../escaped", "/tmp/escaped", "..\\escaped"]) {
      expect(() => parseArchitectureRecord({ ...json, root: outside }), outside).toThrow(/root: must be a relative POSIX path inside the project/);
      expect(() => parseArchitectureRecord({ ...json, frontend: outside }), outside).toThrow(/frontend: must be a relative POSIX path inside the project/);
    }
    expect(parseArchitectureRecord({ ...json, root: "", frontend: null }).root).toBe("");
    expect(() => buildArchitectureRecord({ ...INPUTS.express, root: "../escaped" })).toThrow(ArchitectureInputError);
    expect(() => buildArchitectureRecord({ ...INPUTS.express, frontend: "../web" })).toThrow(/frontend folder "..\/web"/);
  });

  it("the JSON Schema is draft-07 and documented", () => {
    const schema = architectureRecordJsonSchema();
    expect(schema.$schema).toBe("http://json-schema.org/draft-07/schema#");
    expect(schema.title).toBe("Praxis architecture record");
  });
});

describe("serializeArchitectureRecord", () => {
  it("writes keys in the documented order whatever order they were read in", () => {
    const record = recordFor("express");
    const reversed = (value: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(value).reverse()) as Record<string, unknown>;
    const json = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
    const shuffled = reversed({
      ...json,
      layers: (json.layers as Array<Record<string, unknown>>).map(reversed),
      moduleRules: reversed(json.moduleRules as Record<string, unknown>),
      enforcement: reversed(json.enforcement as Record<string, unknown>),
    });
    expect(Object.keys(shuffled)[0]).not.toBe("$schema");
    expect(serializeArchitectureRecord(parseArchitectureRecord(shuffled))).toBe(serializeArchitectureRecord(record));
    const text = serializeArchitectureRecord(record);
    expect(text.indexOf('"$schema"')).toBeLessThan(text.indexOf('"architectureVersion"'));
    expect(text.indexOf('"stack"')).toBeLessThan(text.indexOf('"layers"'));
    expect(text.endsWith("}\n")).toBe(true);
  });

  it.each(KINDS)("%s: matches the snapshot", async (kind) => {
    await expect(serializeArchitectureRecord(recordFor(kind))).toMatchFileSnapshot(`__snapshots__/${kind}/praxis.architecture.json`);
  });
});
