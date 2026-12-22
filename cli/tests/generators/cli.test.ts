import Ajv from "ajv";
import { afterAll, describe, expect, it, vi } from "vitest";
import { SCHEMA_OUTPUTS } from "../../src/cli/command";
import { runCli } from "../../src/cli/run";
import { buildGeneratorSchema, formatGeneratorSchema, GENERATOR_KINDS, GENERATOR_SCHEMA_OUTPUTS } from "../../src/generators";
import { LifecycleUsageError, runLifecycleCommand } from "../../src/lifecycle/cli";
import { cleanupScratch, expressProject, NOW, snapshot, stubPrisma } from "./helpers";

afterAll(cleanupScratch);

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
const validators = Object.fromEntries(GENERATOR_KINDS.map((kind) => [kind, ajv.compile(buildGeneratorSchema(kind))]));

async function run(project: string, args: string[]) {
  const out: string[] = [];
  const errors: string[] = [];
  const code = await runLifecycleCommand("add", args, {
    write: (text) => out.push(text),
    writeError: (text) => errors.push(text),
    cwd: project,
    generators: { now: NOW, prisma: stubPrisma() },
  });
  return { code, out: out.join("\n"), errors: errors.join("\n") };
}

describe("praxiflow add <generator>", () => {
  it("prints a --json result that matches its schema, and a refusal that does too (exit code 4)", async () => {
    const project = await expressProject();
    const first = await run(project, ["resource", "orders", "--fields", "title:string,price:int", "--json"]);
    expect(first.code).toBe(0);
    const result = JSON.parse(first.out);
    expect(validators.resource(result), JSON.stringify(validators.resource.errors)).toBe(true);
    expect(result).toMatchObject({ ok: true, generator: "resource", status: "written", module: "orders" });

    const before = await snapshot(project);
    const again = await run(project, ["resource", "orders", "--json"]);
    expect(again.code).toBe(4);
    const refusal = JSON.parse(again.out);
    expect(validators.resource(refusal), JSON.stringify(validators.resource.errors)).toBe(true);
    expect(refusal).toMatchObject({ ok: false, error: { code: "conflict", exitCode: 4 } });
    expect(again.errors).toBe("");
    expect(await snapshot(project)).toEqual(before);

    for (const [kind, args] of [
      ["endpoint", ["endpoint", "orders", "GET", "/orders/stats", "--json"]],
      ["migration", ["migration", "add_status", "--json"]],
    ] as const) {
      const output = await run(project, [...args]);
      expect(output.code).toBe(0);
      expect(validators[kind](JSON.parse(output.out)), JSON.stringify(validators[kind].errors)).toBe(true);
    }
    const job = await run(project, ["job", "orders", "nightly", "--json"]);
    expect(job.code).toBe(2);
    expect(validators.job(JSON.parse(job.out))).toBe(true);
    expect(JSON.parse(job.out).error.code).toBe("capability_missing");
  });

  it("prints what it wrote and the next steps; a refusal goes to stderr with its exit code", async () => {
    const project = await expressProject();
    const dry = await run(project, ["resource", "orders", "--dry-run"]);
    expect(dry.code).toBe(0);
    expect(dry.out).toMatch(/^Would add resource orders in /);
    expect(dry.out).toContain("  + src/modules/orders/routes.ts\n");
    expect(dry.out).toContain("Nothing was written (--dry-run).");

    const added = await run(project, ["migration", "add_status"]);
    expect(added.out).toContain("Added migration 20261222000000_add_status in ");
    expect(added.out).toContain("Next steps:\n  - Write the SQL in prisma/migrations/20261222000000_add_status/migration.sql");
    const again = await run(project, ["migration", "add_status"]);
    expect(again.code).toBe(4);
    expect(again.out).toBe("");
    expect(again.errors).toMatch(/^Error: prisma\/migrations\/20261222000000_add_status already exists/);
  });

  it("checks the arguments of each generator (exit code 2)", async () => {
    const project = await expressProject();
    const cases: Array<[string[], string]> = [
      [["resource"], "praxiflow add resource needs <name>"],
      [["migration", "a", "b"], 'takes 1 argument (<name>); got "a b"'],
      [["migration", "a", "--fields", "x:string"], "praxiflow add migration does not take --fields"],
      [["endpoint", "orders", "GET"], "needs <path>"],
      [["job", "orders", "x", "--cloud", "aws"], "does not take --cloud"],
      [["resource", "Orders"], 'Did you mean "orders"?'],
    ];
    for (const [args, message] of cases) {
      const output = await run(project, args);
      expect(output.code, args.join(" ")).toBe(2);
      expect(output.errors, args.join(" ")).toContain(message);
    }
    await expect(run(project, ["cache.redis", "--fields", "x:string"])).rejects.toBeInstanceOf(LifecycleUsageError);
  });

  it("has help for each generator", async () => {
    const help = await run(".", ["resource", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toMatch(/^Examples:\n  praxiflow add resource users/);
    expect(help.out).toContain("Field types:\n  string    short text");
    expect((await run(".", ["job", "-h"])).out).toContain("--schedule");
  });
});

describe("praxiflow schema --output add-<generator>", () => {
  it("is registered for every generator and prints its schema", async () => {
    expect(SCHEMA_OUTPUTS).toEqual(expect.arrayContaining([...GENERATOR_SCHEMA_OUTPUTS]));
    for (const output of GENERATOR_SCHEMA_OUTPUTS) {
      const write = vi.fn();
      await runCli(["schema", "--output", output], { create: vi.fn(), write });
      expect(`${write.mock.calls[0][0]}\n`).toBe(formatGeneratorSchema(output));
      const schema = JSON.parse(write.mock.calls[0][0]);
      expect(schema.title).toBe(`praxiflow ${output.replace("-", " ")} --json output (format version 1)`);
    }
  });
});
