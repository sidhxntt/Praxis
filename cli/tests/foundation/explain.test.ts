import { describe, expect, it } from "vitest";
import { EXPLAIN_SCHEMA_VERSION, explain } from "../../src/foundation";
import { recordFor } from "./fixtures";

describe("explain", () => {
  const express = recordFor("express");

  it("explains a module's internal file", () => {
    const result = explain(express, "src/modules/orders/repository.ts");
    expect(result).toMatchObject({
      schemaVersion: EXPLAIN_SCHEMA_VERSION,
      path: "src/modules/orders/repository.ts",
      layer: { id: "modules" },
      feature: { name: "orders", folder: "src/modules/orders", publicEntry: "index.ts", isPublic: false },
      mayImport: ["modules", "config", "platform", "http", "modules:public"],
      importedBy: ["modules (its own feature only)", "root", "tests"],
      generator: 'npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]',
    });
    expect(result.rules).toEqual(expect.arrayContaining([
      "Only orders's index.ts may be imported by other features; this file is internal to orders.",
      "repository.ts is the last step of routes.ts -> service.ts -> repository.ts: it imports no other step.",
      "Data access (src/platform/database.ts, src/generated/**, @prisma/client) belongs here.",
      "Do not read the environment here; only src/config/**, src/server.ts, src/jobs/worker.ts may. Receive config instead.",
    ]));
    expect(result.docs).toEqual(["src/modules/README.md", "ARCHITECTURE.md#layer-modules", "AGENTS.md"]);
  });

  it("explains a module's public entry", () => {
    const result = explain(express, "./src/modules/orders/index.ts");
    expect(result.path).toBe("src/modules/orders/index.ts");
    expect(result.feature?.isPublic).toBe(true);
    expect(result.importedBy).toEqual(["modules (its own feature and other features)", "root", "jobs (public entry only)", "tests"]);
  });

  it("explains the flow position of a route file", () => {
    const result = explain(express, "src/modules/orders/routes.ts");
    expect(result.rules).toContain("routes.ts may import service.ts of its own feature, not repository.ts.");
    expect(result.rules).toContain("No data access here: src/platform/database.ts, src/generated/**, @prisma/client only in repository.ts.");
  });

  it("explains a layer file with anchors", () => {
    const result = explain(express, "src/server.ts");
    expect(result.layer?.id).toBe("root");
    expect(result.mayImport).toEqual(["*"]);
    expect(result.importedBy).toEqual(["root", "tests"]);
    expect(result.rules).toContain("This file may read the environment; validate every value and fail with the key name.");
    expect(result.rules).toContain("Keep its anchors: @praxis:imports, @praxis:config, @praxis:platform, @praxis:middleware, @praxis:shutdown, @praxis:startup.");
    expect(result.generator).toBeNull();
  });

  it("puts router.ts in the composition root, not http", () => {
    expect(explain(express, "src/http/router.ts").layer?.id).toBe("root");
    expect(explain(express, "src/http/errors.ts").layer?.id).toBe("http");
  });

  it("explains a folder by its note", () => {
    expect(explain(express, "src/modules").layer?.id).toBe("modules");
    expect(explain(express, "src/platform/").layer?.id).toBe("platform");
  });

  it("explains a test file", () => {
    const result = explain(express, "src/modules/orders/orders.test.ts");
    expect(result.rules).toContain("This is a test file: it may import what it tests and may read the environment.");
  });

  it("says when a source file is outside every layer", () => {
    const result = explain(express, "src/utils/strings.ts");
    expect(result.layer).toBeNull();
    expect(result.rules[0]).toMatch(/outside every layer/);
    expect(explain(express, "README.md").rules[0]).toMatch(/not part of any layer/);
  });

  it("works for files that do not exist yet", () => {
    expect(explain(express, "src/modules/invoices/service.ts").feature?.name).toBe("invoices");
  });

  it("handles a full-stack backend folder and the frontend", () => {
    const django = recordFor("django");
    const result = explain(django, "backend/modules/orders/views.py");
    expect(result.layer?.id).toBe("modules");
    expect(result.feature?.folder).toBe("backend/modules/orders");
    expect(result.rules).toContain("views.py may import services.py of its own feature, not repositories.py.");
    expect(result.docs[0]).toBe("backend/modules/README.md");
    const frontend = explain(django, "frontend/src/App.tsx");
    expect(frontend.layer).toBeNull();
    expect(frontend.rules[0]).toMatch(/in the frontend/);
    expect(explain(django, "docs/notes.md").rules[0]).toMatch(/outside the backend folder \(backend\/\)/);
    expect(explain(django, "backend/core/platform/cache.py").layer?.id).toBe("platform");
    expect(explain(django, "backend/core/config.py").rules).toContain("This file may read the environment; validate every value and fail with the key name.");
  });

  it("explains Go modules through exported identifiers", () => {
    const result = explain(recordFor("gin"), "internal/modules/orders/service.go");
    expect(result.importedBy).toEqual([
      "modules (its own feature; other features through its exported identifiers)",
      "root",
      "jobs (exported identifiers only)",
    ]);
    expect(result.rules).toContain("Other features use orders only through its exported identifiers; keep repository types unexported.");
  });

  it("explains Convex features and shared code", () => {
    const convex = recordFor("convex");
    const handler = explain(convex, "convex/tasks/handler.ts");
    expect(handler.layer?.id).toBe("modules");
    expect(handler.rules).toContain("Data access (ctx.db) belongs here.");
    const query = explain(convex, "convex/tasks/queries.ts");
    expect(query.rules).toContain("queries.ts may import handler.ts of its own feature, not mutations.ts, actions.ts, internal.ts.");
    expect(explain(convex, "convex/_shared/auth.ts").layer?.id).toBe("shared");
    expect(explain(convex, "convex/schema.ts").layer?.id).toBe("schema");
    expect(explain(convex, "convex/tasks").feature?.name).toBe("tasks");
  });

  it("explains a Supabase function: no other function may import it", () => {
    const supabase = recordFor("supabase");
    const result = explain(supabase, "supabase/functions/send-email/handler.ts");
    expect(result.layer?.id).toBe("functions");
    expect(result.importedBy[0]).toBe("functions (its own feature only)");
    expect(result.rules).toContain("No other functions folder imports send-email's files; put shared code in the shared layer.");
    expect(result.generator).toBe("npx praxiflow@2.0.0 add function <name> --auth user|webhook|hook|public|operator");
    expect(explain(supabase, "supabase/migrations/20261221000000_init.sql").generators).toEqual([
      'npx praxiflow@2.0.0 add resource <name> [--fields "title:text,price:numeric"]',
      'npx praxiflow@2.0.0 add rpc <name> --role authenticated|service_role',
      'npx praxiflow@2.0.0 add job <name> --schedule "0 3 * * *"',
      "npx praxiflow@2.0.0 add migration <name>",
    ]);
  });

  it("is JSON-ready and deterministic", () => {
    const first = JSON.stringify(explain(express, "src/modules/orders/service.ts"));
    expect(JSON.parse(first)).toEqual(explain(express, "src/modules/orders/service.ts"));
    expect(JSON.stringify(explain(express, "src/modules/orders/service.ts"))).toBe(first);
  });
});
