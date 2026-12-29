import { describe, expect, it } from "vitest";
import { hasAnchor, insertAtAnchor } from "../../src/generators/changes";
import { operationName, parseEndpoint } from "../../src/generators/endpoint";
import { componentNames, insertOperation, operationIds, pathItems } from "../../src/generators/express/openapi";
import { parseFields } from "../../src/generators/fields";
import { checkSchedule } from "../../src/generators/job";
import { checkFeatureName, checkJobName, checkMigrationName, resourceNames, singular } from "../../src/generators/names";
import { addBackRelation, idColumn, migrationsNamed, nextMigrationTimestamp, parsePrismaModels } from "../../src/generators/prisma";
import { GeneratorError } from "../../src/generators/types";

function refusal(run: () => unknown): GeneratorError {
  try {
    run();
  } catch (error) {
    if (error instanceof GeneratorError) return error;
    throw error;
  }
  throw new Error("expected a GeneratorError");
}

describe("names", () => {
  it("derives every identifier from the feature name", () => {
    expect(resourceNames("orders")).toEqual({
      feature: "orders",
      segment: "orders",
      model: "Order",
      delegate: "order",
      pluralPascal: "Orders",
      pluralCamel: "orders",
      label: "order",
      labelPlural: "orders",
      singularSnake: "order",
    });
    expect(resourceNames("order_items")).toMatchObject({ segment: "order-items", model: "OrderItem", delegate: "orderItem", pluralPascal: "OrderItems", label: "order item" });
    expect(resourceNames("categories").model).toBe("Category");
  });

  it("singularises by suffix and leaves singular-looking words alone", () => {
    expect(["users", "categories", "addresses", "boxes", "status", "analysis", "news", "inventory", "days"].map(singular))
      .toEqual(["user", "category", "address", "box", "status", "analysis", "new", "inventory", "day"]);
  });

  it("refuses names that cannot be a folder, a table and a URL segment, with a suggestion", () => {
    expect(refusal(() => checkFeatureName("OrderItems")).message).toContain('Did you mean "order_items"?');
    expect(refusal(() => checkFeatureName("order-items")).code).toBe("usage");
    expect(refusal(() => checkFeatureName("orders_")).exitCode).toBe(2);
    expect(refusal(() => checkFeatureName("health")).message).toContain("reserved");
    expect(checkFeatureName("orders")).toBe("orders");
  });

  it("normalises migration and job names", () => {
    expect(checkMigrationName("Add order status")).toBe("add_order_status");
    expect(checkMigrationName("add-order-status")).toBe("add_order_status");
    expect(refusal(() => checkMigrationName("2024")).code).toBe("usage");
    expect(checkJobName("send-receipts")).toBe("sendReceipts");
    expect(checkJobName("send_receipts")).toBe("sendReceipts");
    expect(refusal(() => checkJobName("send receipts!")).code).toBe("usage");
  });
});

describe("--fields", () => {
  it("parses types, optional fields, refs and columns", () => {
    expect(parseFields("title:string, price:int ,notes:text?,ownerId:ref(users),parentId:ref(categories)?")).toEqual([
      { name: "title", type: "string", optional: false, column: "title" },
      { name: "price", type: "int", optional: false, column: "price" },
      { name: "notes", type: "text", optional: true, column: "notes" },
      { name: "ownerId", type: "ref", optional: false, column: "owner_id", target: "users" },
      { name: "parentId", type: "ref", optional: true, column: "parent_id", target: "categories" },
    ]);
    expect(parseFields(undefined)).toEqual([]);
    expect(parseFields("  ")).toEqual([]);
  });

  it("refuses each mistake with the rule", () => {
    const cases: Array<[string, string]> = [
      ["title", "is not name:type"],
      ["title:str", "is not one of string, text"],
      ["price:integer", "Use int or float"],
      ["Title:string", "must be camelCase"],
      ["id:string", "added to every resource"],
      ["owner:ref(users)", "must end in Id"],
      ["ownerId:ref", "name the resource it points to"],
      ["title:string(80)", "only ref takes an argument"],
      ["title:string,title:text", "appears twice"],
      ["title:string,,price:int", "empty entry"],
      ["owner:string,ownerId:ref(users)", "relation field named \"owner\""],
    ];
    for (const [input, message] of cases) {
      const error = refusal(() => parseFields(input));
      expect(error.code, input).toBe("usage");
      expect(error.message, input).toContain(message);
    }
  });
});

const SCHEMA = `datasource db {
  provider = "postgresql"
}

// @praxis:models
/// Accounts.
model User {
  id           String   @id @default(uuid()) @db.Uuid
  email        String   @unique
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(3)

  @@map("users")
}

model Counter {
  id    Int @id @default(autoincrement())
  label String?
}
`;

describe("prisma/schema.prisma", () => {
  it("reads models, tables and id columns", () => {
    const models = parsePrismaModels(SCHEMA);
    expect(models.map((model) => [model.name, model.table, model.fields.map((field) => field.name)])).toEqual([
      ["User", "users", ["id", "email", "createdAt"]],
      ["Counter", "Counter", ["id", "label"]],
    ]);
    expect(idColumn(models[0])).toEqual({ field: "id", type: "String", native: "@db.Uuid", uuid: true });
    expect(idColumn(models[1])).toEqual({ field: "id", type: "Int", native: "", uuid: false });
  });

  it("adds a back-relation as the model's last field, lined up with its columns", () => {
    const [user] = parsePrismaModels(SCHEMA);
    const next = addBackRelation(SCHEMA, user, ["orders", "Order[]", '@relation("OrderOwner")']);
    expect(next).toContain('  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(3)\n  orders       Order[]  @relation("OrderOwner")\n\n  @@map("users")');
  });

  it("numbers migrations from midnight UTC, one second after the newest", () => {
    const day = new Date(Date.UTC(2026, 11, 22, 15, 30));
    expect(nextMigrationTimestamp([], day)).toBe("20261222000000");
    expect(nextMigrationTimestamp(["20261221000000_idempotency_keys", "migration_lock.toml"], day)).toBe("20261222000000");
    expect(nextMigrationTimestamp(["20261222000000_users", "20261222000001_create_orders"], day)).toBe("20261222000002");
    // A project Praxis did not write names its migrations its own way.
    expect(nextMigrationTimestamp(["20270101120000_AddOrders"], day)).toBe("20270101120001");
    expect(nextMigrationTimestamp(["20261231235959_late"], day)).toBe("20270101000000");
    expect(migrationsNamed(["20261222000000_users", "20261222000001_create_users_x"], "users")).toEqual(["20261222000000_users"]);
  });
});

describe("anchors", () => {
  it("inserts above the one anchor line, keeping its indentation for the caller", () => {
    const text = "a\n  // @praxis:routes\nb\n";
    expect(insertAtAnchor(text, "routes", "  one\n  two", "router.ts")).toBe("a\n  one\n  two\n  // @praxis:routes\nb\n");
    expect(insertAtAnchor("x\r\n# @praxis:openapi-paths\r\n", "openapi-paths", "  /p:", "o.yaml")).toBe("x\r\n  /p:\r\n# @praxis:openapi-paths\r\n");
    expect(hasAnchor(text, "routes")).toBe(true);
    expect(hasAnchor(text, "route")).toBe(false);
  });

  it("refuses a missing or repeated anchor with exit code 4", () => {
    const missing = refusal(() => insertAtAnchor("a\n", "routes", "x", "router.ts"));
    expect(missing.code).toBe("missing_anchor");
    expect(missing.exitCode).toBe(4);
    expect(refusal(() => insertAtAnchor("// @praxis:routes\n// @praxis:routes\n", "routes", "x", "router.ts")).message).toContain("2 times");
  });
});

describe("endpoints", () => {
  it("accepts {param}, :param and an optional /api/v1 prefix", () => {
    const expected = { method: "POST", segments: ["orders", { param: "id" }, "cancel"] };
    expect(parseEndpoint("post", "/orders/{id}/cancel")).toEqual(expected);
    expect(parseEndpoint("POST", "/api/v1/orders/:id/cancel")).toEqual(expected);
    expect(parseEndpoint("POST", "orders/{id}/cancel")).toEqual(expected);
    expect(operationName(parseEndpoint("GET", "/orders/{id}/summary"))).toBe("getOrdersByIdSummary");
    expect(operationName(parseEndpoint("GET", "/order-items/stats"))).toBe("getOrderItemsStats");
  });

  it("refuses methods and paths the router cannot match exactly", () => {
    expect(refusal(() => parseEndpoint("HEAD", "/orders")).message).toContain("Use one of GET, POST, PUT, PATCH, DELETE");
    expect(refusal(() => parseEndpoint("GET", "/orders/")).message).toContain("ends with a slash");
    expect(refusal(() => parseEndpoint("GET", "/api/v1")).message).toContain("no path");
    expect(refusal(() => parseEndpoint("GET", "/Orders")).message).toContain("not a valid path segment");
    expect(refusal(() => parseEndpoint("GET", "/a/{id}/b/{id}")).message).toContain("twice");
  });

  it("checks cron schedules", () => {
    expect(checkSchedule(" 0  3 * * * ")).toBe("0 3 * * *");
    expect(checkSchedule("*/5 * * * MON-FRI")).toBe("*/5 * * * MON-FRI");
    expect(refusal(() => checkSchedule("daily")).code).toBe("usage");
  });
});

describe("OpenAPI text", () => {
  const document = `openapi: 3.1.0
paths:
  /api/v1/orders/{id}:
    parameters:
      - name: id
    get:
      operationId: getOrder

  # @praxis:openapi-paths
components:
  schemas:
    Order:
      type: object
  responses:
    NotFound:
      description: x
`;

  it("reads path items, operation ids and component names", () => {
    expect(pathItems(document)).toEqual([{ path: "/api/v1/orders/{id}", methods: ["get"], start: 2, end: 8, pathParameters: true }]);
    expect([...operationIds(document)]).toEqual(["getOrder"]);
    expect([...componentNames(document)]).toEqual(["schemas/Order", "responses/NotFound"]);
  });

  it("adds an operation at the end of an existing path item", () => {
    const [item] = pathItems(document);
    const next = insertOperation(document, item, ["    put:", "      operationId: putOrder"]);
    expect(next).toContain("      operationId: getOrder\n    put:\n      operationId: putOrder\n\n  # @praxis:openapi-paths");
  });
});
