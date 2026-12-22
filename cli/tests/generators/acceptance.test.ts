import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import { snapshot } from "./helpers";

/**
 * Phase 1 acceptance for the Express generators (spec 15), end to end:
 * generate an Express project with the built CLI, install it, add users and
 * orders (orders references users), and run the project's own lint, type
 * check, unit and contract tests, architecture check, migrations and
 * integration tests against PostgreSQL in Docker, plus Prisma's drift check.
 * Then ten more generator runs and the same checks; then re-runs that must
 * refuse (exit code 4) without changing a file.
 *
 * Needs Docker and the network (npm install), so it runs only with
 * PRAXIS_GENERATORS_E2E=1:
 *
 *   PRAXIS_GENERATORS_E2E=1 npx vitest run tests/generators/acceptance.test.ts
 */
const enabled = process.env.PRAXIS_GENERATORS_E2E === "1";
const container = `p2gen-e2e-${process.pid}`;
const port = 55400 + (process.pid % 90);

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): { status: number; output: string } {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, encoding: "utf8", timeout: 600_000 });
  return { status: result.status ?? 1, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

describe.skipIf(!enabled)("Express generators, end to end (PRAXIS_GENERATORS_E2E=1)", () => {
  let cli: BuiltCli;
  let workspace: string;
  let project: string;
  const database = `postgresql://app:app@127.0.0.1:${port}/app`;

  beforeAll(() => {
    cli = buildCli();
    workspace = mkdtempSync(path.join(os.tmpdir(), "praxis-generators-e2e-"));
    execFileSync("docker", ["run", "-d", "--rm", "--name", container, "-p", `127.0.0.1:${port}:5432`, "-e", "POSTGRES_USER=app", "-e", "POSTGRES_PASSWORD=app", "-e", "POSTGRES_DB=app", "postgres:17.12-alpine"]);
    const created = run(process.execPath, [cli.entry, "api", "--type", "backend", "--stack", "express", "--auth", "none", "--no-git", "--no-install"], workspace);
    expect(created.status, created.output).toBe(0);
    project = path.join(workspace, "api");
    const install = run("npm", ["install", "--no-audit", "--no-fund"], project);
    expect(install.status, install.output).toBe(0);
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (run("docker", ["exec", container, "pg_isready", "-U", "app", "-d", "app"], workspace).status === 0) break;
      spawnSync("sleep", ["1"]);
    }
  }, 900_000);

  afterAll(() => {
    spawnSync("docker", ["rm", "-f", container]);
    if (workspace) rmSync(workspace, { recursive: true, force: true });
    cli?.cleanup();
  });

  const praxiflow = (...args: string[]) => run(process.execPath, [cli.entry, "add", ...args], project);

  function checks(): void {
    run("docker", ["exec", container, "psql", "-q", "-U", "app", "-d", "postgres", "-c", "DROP DATABASE IF EXISTS app WITH (FORCE)", "-c", "CREATE DATABASE app"], project);
    for (const script of ["lint", "typecheck", "test", "lint:architecture", "migrate", "test:integration"]) {
      const result = run("npm", ["run", script], project, { DATABASE_URL: database });
      expect(result.status, `npm run ${script}\n${result.output}`).toBe(0);
    }
    const drift = run("npx", ["prisma", "migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--exit-code"], project, { DATABASE_URL: database, PRISMA_HIDE_UPDATE_MESSAGE: "1" });
    expect(drift.status, drift.output).toBe(0);
  }

  it("add resource orders (after users) passes the project's checks with no edits", () => {
    for (const args of [["resource", "users", "--fields", "email:string,name:string?"], ["resource", "orders", "--fields", "title:string,price:int,ownerId:ref(users)"]]) {
      const result = praxiflow(...args);
      expect(result.status, result.output).toBe(0);
    }
    checks();
  }, 900_000);

  it("ten more generator runs in sequence still pass", () => {
    const runs = [
      ["endpoint", "orders", "POST", "/orders/{id}/cancel"],
      ["endpoint", "orders", "GET", "/orders/stats"],
      ["migration", "add_order_status"],
      ["resource", "products", "--fields", "name:string,price:float,description:text?,active:boolean,launchedAt:datetime?,sku:uuid"],
      ["resource", "order_items", "--fields", "orderId:ref(orders),productId:ref(products),quantity:int"],
      ["endpoint", "users", "GET", "/users/:id/orders"],
      ["endpoint", "products", "PUT", "/products/{id}"],
      ["migration", "backfill_skus"],
      ["resource", "categories", "--fields", "name:string,parentId:ref(categories)?"],
      ["endpoint", "order_items", "DELETE", "/order-items/{id}/archive"],
    ];
    for (const args of runs) {
      const result = praxiflow(...args);
      expect(result.status, `${args.join(" ")}\n${result.output}`).toBe(0);
    }
    checks();
  }, 1_800_000);

  it("re-running a generator refuses with exit code 4 and changes nothing", async () => {
    const files = () => snapshot(project, ["node_modules", "src/generated"]);
    const before = await files();
    for (const args of [["resource", "orders"], ["endpoint", "orders", "POST", "/orders/{id}/cancel"], ["migration", "add_order_status"]]) {
      const result = praxiflow(...args, "--json");
      expect(result.status, result.output).toBe(4);
      expect(JSON.parse(result.output).error.code).toBe("conflict");
    }
    expect(await files()).toEqual(before);
  }, 300_000);
});
