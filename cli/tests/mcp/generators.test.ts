import Ajv from "ajv";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildGeneratorSchema, GENERATOR_KINDS } from "../../src/generators";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { createMcpServer } from "../../src/mcp/server";
import { validateConfig } from "../../src/config/schema";
import { generate } from "../lifecycle/helpers";
import { cleanupScratch, expressProject, snapshot } from "../generators/helpers";

/**
 * MCP parity for the feature generators (spec 10.5): add_resource,
 * add_endpoint, add_job and add_migration take the CLI's inputs and return
 * its --json result, refusals included.
 */

afterAll(cleanupScratch);

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
const validators = Object.fromEntries(GENERATOR_KINDS.map((kind) => [kind, ajv.compile(buildGeneratorSchema(kind))]));

let epoch: string | undefined;
beforeEach(() => {
  // Migration folders follow the clock; pin it for the CLI and the tools alike.
  epoch = process.env.SOURCE_DATE_EPOCH;
  process.env.SOURCE_DATE_EPOCH = String(Date.UTC(2026, 11, 22) / 1000);
});
afterEach(() => {
  if (epoch === undefined) delete process.env.SOURCE_DATE_EPOCH;
  else process.env.SOURCE_DATE_EPOCH = epoch;
});

async function connect(): Promise<Client> {
  const server = createMcpServer();
  const client = new Client({ name: "generators-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const response = await client.callTool({ name, arguments: args });
  return { isError: response.isError === true, value: response.structuredContent as Record<string, any> };
}

async function cli(project: string, args: string[]): Promise<Record<string, any>> {
  const out: string[] = [];
  await runLifecycleCommand("add", [...args, "--json"], { write: (text) => out.push(text), cwd: project });
  return JSON.parse(out.join("\n"));
}

const withoutRoot = (value: Record<string, any>) => ({ ...value, root: "<root>" });

describe("generator tools", () => {
  it("are listed with their inputs", async () => {
    const client = await connect();
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
    expect(byName.add_resource.inputSchema.required).toEqual(["name"]);
    expect(Object.keys(byName.add_resource.inputSchema.properties ?? {})).toEqual(["project", "name", "fields", "dryRun"]);
    expect(byName.add_endpoint.inputSchema.required).toEqual(["module", "method", "path"]);
    expect((byName.add_endpoint.inputSchema.properties as Record<string, { enum?: string[] }>).method.enum).toEqual(["GET", "POST", "PUT", "PATCH", "DELETE"]);
    expect(Object.keys(byName.add_job.inputSchema.properties ?? {})).toEqual(["project", "module", "name", "schedule", "function", "dryRun"]);
    expect(byName.add_migration.inputSchema.required).toEqual(["name"]);
    for (const name of ["add_resource", "add_endpoint", "add_job", "add_migration"]) {
      expect(byName[name].annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    }
    await client.close();
  });

  it("return what the CLI's --json prints, refusals included", async () => {
    const client = await connect();
    const viaTool = await expressProject();
    const viaCli = await expressProject();

    const migration = await call(client, "add_migration", { project: viaTool, name: "add_status" });
    expect(migration.isError).toBe(false);
    expect(validators.migration(migration.value)).toBe(true);
    expect(withoutRoot(migration.value)).toEqual(withoutRoot(await cli(viaCli, ["migration", "add_status"])));

    // add_resource runs the project's Prisma CLI, which these projects do not have installed: a dry run needs none.
    const resource = await call(client, "add_resource", { project: viaTool, name: "orders", fields: "title:string", dryRun: true });
    expect(resource.isError).toBe(false);
    expect(validators.resource(resource.value)).toBe(true);
    expect(withoutRoot(resource.value)).toEqual(withoutRoot(await cli(viaCli, ["resource", "orders", "--fields", "title:string", "--dry-run"])));
    const missingPrisma = await call(client, "add_resource", { project: viaTool, name: "orders" });
    expect(missingPrisma).toMatchObject({ isError: true, value: { ok: false, error: { code: "missing_tools", exitCode: 3 } } });

    const before = await snapshot(viaTool);
    const again = await call(client, "add_migration", { project: viaTool, name: "add_status" });
    expect(again).toMatchObject({ isError: true, value: { ok: false, error: { code: "conflict", exitCode: 4 } } });
    expect(validators.migration(again.value)).toBe(true);
    expect(again.value).toEqual(await cli(viaTool, ["migration", "add_status"]));
    const job = await call(client, "add_job", { project: viaTool, module: "orders", name: "nightly", schedule: "0 3 * * *" });
    expect(job).toMatchObject({ isError: true, value: { error: { code: "capability_missing", exitCode: 2 } } });
    const endpoint = await call(client, "add_endpoint", { project: viaTool, module: "orders", method: "GET", path: "/orders/stats" });
    expect(endpoint).toMatchObject({ isError: true, value: { error: { code: "usage" } } });
    expect(await snapshot(viaTool)).toEqual(before);
    await client.close();
  });

  it("give the Convex generators the CLI's inputs and output: add_function, add_internal, add_resource", async () => {
    const convex = () => generate(validateConfig({
      schemaVersion: 4,
      name: "app",
      shape: "backend",
      packageManager: "npm",
      backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
    }));
    const client = await connect();
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
    // feature is optional: an Edge Function on Supabase has none.
    expect(byName.add_function.inputSchema.required).toEqual(["name", "auth"]);
    expect(Object.keys(byName.add_function.inputSchema.properties ?? {})).toEqual(["project", "feature", "name", "auth", "kind", "dryRun"]);
    expect(byName.add_internal.inputSchema.required).toEqual(["feature", "name"]);
    const viaTool = await convex();
    const viaCli = await convex();
    const resource = await call(client, "add_resource", { project: viaTool, name: "tasks", fields: "title:string" });
    expect(resource.isError).toBe(false);
    expect(validators.resource(resource.value)).toBe(true);
    expect(withoutRoot(resource.value)).toEqual(withoutRoot(await cli(viaCli, ["resource", "tasks", "--fields", "title:string"])));
    const fn = await call(client, "add_function", { project: viaTool, feature: "tasks", name: "archive", auth: "user" });
    expect(validators.function(fn.value)).toBe(true);
    expect(withoutRoot(fn.value)).toEqual(withoutRoot(await cli(viaCli, ["function", "tasks", "archive", "--auth", "user"])));
    const internal = await call(client, "add_internal", { project: viaTool, feature: "tasks", name: "recount" });
    expect(validators.internal(internal.value)).toBe(true);
    expect(withoutRoot(internal.value)).toEqual(withoutRoot(await cli(viaCli, ["internal", "tasks", "recount"])));
    expect(await snapshot(viaTool, ["node_modules"])).toEqual(await snapshot(viaCli, ["node_modules"]));
    const refused = await call(client, "add_function", { project: viaTool, feature: "tasks", name: "archive", auth: "user" });
    expect(refused).toMatchObject({ isError: true, value: { ok: false, error: { code: "conflict", exitCode: 4 } } });
    await client.close();
  });
});
