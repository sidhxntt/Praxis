import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, describe, expect, it } from "vitest";
import { ADOPT_FLAGS } from "../../src/cli/command";
import { runCli } from "../../src/cli/run";
import { createMcpServer } from "../../src/mcp/server";
import { adopt, cleanupScratch, commit, git, manifest, read, repository, scratch, snapshot, write } from "./helpers";

/*
 * praxiflow adopt --check: which repositories can be adopted, and why not.
 * The fixture is an ordinary Express API Praxis did not write.
 */

afterAll(cleanupScratch);

const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((blocker) => blocker.code);

describe("praxiflow adopt --check on a repository it can adopt", () => {
  it("reports what it found and what would change, and writes nothing", async () => {
    const root = await repository();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect({ exitCode, ok: data.ok, action: data.action, project: data.project }).toEqual({ exitCode: 0, ok: true, action: "check", project: root });
    expect(await snapshot(root)).toEqual(before);

    expect(data.detected).toMatchObject({
      name: "orders-api",
      packageManager: "npm",
      versions: { express: "5.3.0", prisma: "7.10.1" },
      app: {
        entry: "src/index.ts", build: "npm run build", start: "npm run start", test: "npm run test",
        portVariable: "PORT", port: 3000, databaseVariables: ["DATABASE_URL"], postgresImage: "postgres:16-alpine",
      },
      environment: ["DATABASE_URL", "JWT_SECRET", "PORT"],
      migrations: ["20250310091500_init", "20250402140210_AddOrders", "20300114083000_user_name_order_status"],
      deployment: [".github/workflows/deploy.yml", "Dockerfile", "docker-compose.yml"],
    });
    expect(data.detected.routes).toEqual([
      { method: "POST", path: "/api/login", source: "src/app.ts:15" },
      { method: "GET", path: "/api/orders", source: "src/routes/orders.ts:19" },
      { method: "POST", path: "/api/orders", source: "src/routes/orders.ts:23" },
      { method: "GET", path: "/api/orders/:id", source: "src/routes/orders.ts:31" },
      { method: "POST", path: "/api/orders/:id/close", source: "src/routes/orders.ts:37" },
      { method: "GET", path: "/api/users", source: "src/routes/users.ts:7" },
      { method: "POST", path: "/api/users", source: "src/routes/users.ts:11" },
      { method: "GET", path: "/health", source: "src/app.ts:11" },
    ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : 1)));
    expect(data.config).toMatchObject({ schemaVersion: 4, name: "orders-api", shape: "backend", backend: { stack: "express", database: "postgres", auth: { provider: "none" } } });

    // Only code nothing runs yet, and one migration dated after the project's last one.
    expect(data.changes.files).toContain("src/platform/database.ts");
    expect(data.changes.files).toContain("prisma/migrations/20300114083001_idempotency_keys/migration.sql");
    expect(data.changes.files.filter((file: string) => !/^(src\/(config|platform|http)\/|openapi\/|prisma\/migrations\/2030)/.test(file))).toEqual([]);
    expect(data.changes.dependencies).toEqual(expect.arrayContaining(["zod@4.6.7", "pino@10.4.0"]));
    expect(data.changes.dependencies.join(" ")).not.toMatch(/express@|vitest|eslint/);
    const later = new Map(data.changes.later.map((item: { path: string }) => [item.path, item]));
    expect(later.get("Dockerfile")).toMatchObject({ stage: 3, reason: expect.stringContaining("has its own") });
    expect(later.get("src/app.ts")).toMatchObject({ stage: 3, reason: expect.stringContaining("has its own") });
    expect(later.get("src/server.ts")).toMatchObject({ stage: 3 });
    expect(later.get(".github/workflows/ci.yml")).toMatchObject({ stage: 4 });
    expect(later.has("README.md")).toBe(false);
  });

  it("never repeats a value from .env.example or .env", async () => {
    const root = await repository({ ".env.example": "DATABASE_URL=postgres://x:hunter2@localhost/x\n" });
    await write(root, { ".env": "DATABASE_URL=postgresql://app:sekrit@db.acme.io/live\n" });
    const { data } = await adopt(root, "--check");
    expect(data.ok).toBe(true);
    expect(JSON.stringify(data)).not.toMatch(/hunter2|sekrit|acme\.io/);
  });

  it("holds back a file whose imports the project already has under the same name", async () => {
    const { data } = await adopt(await repository({ "src/platform/logger.ts": "export const log = console.log;\n" }), "--check");
    expect(data.changes.files).not.toContain("src/platform/logger.ts");
    expect(data.changes.files).not.toContain("src/platform/database.ts");
    expect(data.changes.files).toContain("src/config/index.ts");
    expect(data.changes.later.find((item: { path: string }) => item.path === "src/platform/lifecycle.ts").reason).toBe("it uses src/platform/logger.ts, which waits");
  });

  it("notes a committed .env and a router nothing mounts", async () => {
    const root = await repository({
      ".gitignore": "node_modules\n",
      ".env": "JWT_SECRET=committed-value\n",
      "src/routes/reports.ts": 'import { Router } from "express";\nexport const reports = Router();\nreports.get("/daily", (_req, res) => { res.json([]); });\n',
    });
    const { data } = await adopt(root, "--check");
    expect(data.ok).toBe(true);
    expect(data.notes.join("\n")).toContain("GET /daily (src/routes/reports.ts:3)");
    expect(data.notes.join("\n")).toContain("Committed to Git: .env.");
    expect(JSON.stringify(data)).not.toContain("committed-value");
  });

  it("finds the entry file of a start script that loads another module first", async () => {
    const start = async (script: string) => (await adopt(await repository({
      "package.json": await manifest({}, { scripts: { build: "tsc", start: script } }),
      "src/instrument.ts": "export {};\n",
    }), "--check")).data.detected.app.entry;
    expect(await start("node --enable-source-maps --import ./dist/instrument.js dist/index.js")).toBe("src/index.ts");
    expect(await start("node -r ./dist/instrument.js dist/index.js")).toBe("src/index.ts");
    expect(await start("node --import=./dist/instrument.js --env-file=.env dist/index.js")).toBe("src/index.ts");
  });

  it("reads only what Git knows, whichever file ignores the rest", async () => {
    const root = await repository();
    await write(root, { ".git/info/exclude": ".worktrees\n", ".worktrees/copy/package.json": '{"dependencies":{"express":"5"}}\n' });
    expect((await adopt(root, "--check")).data.blockers).toEqual([]);
  });

  it("prints the same as text", async () => {
    const root = await repository();
    let printed = "";
    await runCli(["adopt", "--check", `--project=${root}`], { create: async () => undefined, write: (text) => { printed = text; } });
    expect(printed).toContain("Starts from src/index.ts. 8 routes found by reading the code, 3 migrations.");
    expect(printed).toContain("This repository can be adopted.");
    expect(printed).toMatch(/Nothing was written\. Start with: praxiflow adopt$/);
  });
});

describe("a repository it refuses", () => {
  const NEST = { "@nestjs/core": "^11.0.0", "@nestjs/platform-express": "^11.0.0" };

  it.each<[string, () => Promise<Record<string, string | null>>, string, RegExp]>([
    ["NestJS", async () => ({ "package.json": await manifest(NEST) }), "stack-unsupported", /NestJS/],
    ["Fastify", async () => ({ "package.json": await manifest({ express: null, fastify: "^5.0.0" }) }), "stack-unsupported", /Fastify/],
    ["Rails", async () => ({ "package.json": null, Gemfile: 'gem "rails", "~> 8.0"\n' }), "stack-unsupported", /Rails/],
    ["FastAPI", async () => ({ "package.json": null, "requirements.txt": "fastapi==0.120\n" }), "stack-unsupported", /FastAPI/],
    ["Django", async () => ({ "package.json": null, "manage.py": "", "requirements.txt": "Django==5.2\n" }), "stack-not-available", /Django is not available yet/],
    ["Gin", async () => ({ "package.json": null, "go.mod": "module x\nrequire github.com/gin-gonic/gin v1.11.0\n" }), "stack-not-available", /Gin is not available yet/],
    ["Convex", async () => ({ "package.json": await manifest({ express: null, convex: "^1.30.0" }) }), "stack-not-available", /Convex is not available yet/],
    ["Supabase", async () => ({ "package.json": await manifest({ express: null }), "supabase/config.toml": "" }), "stack-not-available", /Supabase is not available yet/],
    ["a frontend", async () => ({ "package.json": await manifest({ express: null, next: "16.0.0" }) }), "stack-unsupported", /Next\.js/],
    ["a frontend that lists Express and never imports it", async () => ({ "package.json": await manifest({ "react-dom": "^19.0.0" }), src: null, "src/App.tsx": "export {};\n" }), "stack-unsupported", /React project with no Express backend/],
    ["Python without Django", async () => ({ "package.json": null, "requirements.txt": "duckdb==1.4\n" }), "stack-unsupported", /Praxis's Python stack is Django/],
    ["Flutter", async () => ({ "package.json": null, "pubspec.yaml": "name: app\n" }), "stack-unsupported", /Flutter/],
    ["an unknown project", async () => ({ "package.json": await manifest({ express: null }) }), "stack-unknown", /no backend Praxis knows at the root/],
    ["a repository with its projects in folders", async () => ({
      "package.json": null, "api/pyproject.toml": 'dependencies = ["fastapi>=0.115"]\n', "web/package.json": '{"dependencies":{"next":"15.5.0"}}\n',
    }), "stack-unknown", /Its folders hold api \(FastAPI\), web \(Next\.js\)\./],
  ])("%s, by name and with nothing else to fix", async (_name, changes, code, message) => {
    const root = await repository(await changes());
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect(exitCode).toBe(1);
    expect(codes(data)).toEqual([code]);
    expect(data.blockers[0].message).toMatch(message);
    expect(data).toMatchObject({ ok: false, detected: null, config: null, changes: null });
    expect(await snapshot(root)).toEqual(before);
  });

  it.each<[string, () => Promise<Record<string, string | null>>, string[], RegExp]>([
    ["Express 4", async () => ({ "package.json": await manifest({ express: "^4.21.0" }) }), ["express-version"], /Express 4\. Adoption needs Express 5/],
    ["Prisma 6", async () => ({ "package.json": await manifest({ prisma: "~6.19.0", "@prisma/client": "~6.19.0" }) }), ["prisma-version"], /Prisma 6\. Adoption needs Prisma 7/],
    ["Prisma 8", async () => ({ "package.json": await manifest({ prisma: "8.0.1", "@prisma/client": "8.0.1" }) }), ["prisma-version"], /newer than the Prisma 7/],
    ["JavaScript", async () => ({
      "package.json": await manifest({ typescript: null }), "tsconfig.json": null, "src/index.ts": null, "src/index.js": "process.env.PORT;\n",
    }), ["not-typescript"], /JavaScript/],
    ["part JavaScript", async () => ({ "src/old.js": "export {};\n" }), ["not-typescript"], /src\/old\.js/],
    ["CommonJS", async () => ({ "package.json": await manifest({}, { type: undefined }) }), ["not-esm"], /CommonJS/],
    ["MongoDB", async () => ({ "package.json": await manifest({ mongoose: "^9.0.0", prisma: null, "@prisma/client": null }), prisma: null }), ["mongodb"], /MongoDB/],
    ["MySQL through Prisma", async () => ({ "prisma/schema.prisma": 'datasource db {\n  provider = "mysql"\n}\n' }), ["not-postgresql"], /mysql/],
    ["another data layer", async () => ({ "package.json": await manifest({ typeorm: "^0.3.0", prisma: null, "@prisma/client": null }) }), ["no-prisma"], /TypeORM/],
    ["no migration history", async () => ({ "prisma/migrations": null }), ["no-migrations"], /no migration history/],
    ["a last migration without a timestamp", async () => ({ "prisma/migrations/later_fix/migration.sql": "SELECT 1;\n" }), ["migration-names"], /later_fix/],
    ["an idempotency_keys table of its own", async () => ({
      "prisma/schema.prisma": 'datasource db {\n  provider = "postgresql"\n}\n\nmodel Replay {\n  id Int @id\n\n  @@map("idempotency_keys")\n}\n',
    }), ["idempotency-table"], /idempotency_keys/],
    ["several applications", async () => ({ "apps/admin/package.json": "{}\n" }), ["several-applications"], /apps\/admin\/package\.json/],
    ["a frontend beside it", async () => ({ "package.json": await manifest({ "react-dom": "^19.0.0" }) }), ["frontend-present"], /React beside Express/],
    ["no lockfile", async () => ({ "package-lock.json": null }), ["no-lockfile"], /no lockfile/],
    ["no start script", async () => ({ "package.json": await manifest({}, { scripts: { build: "tsc" } }) }), ["no-start-script"], /no start script/],
    ["a Praxis project", async () => ({ "praxis.config.json": "{}\n" }), ["already-praxis"], /already has praxis\.config\.json/],
    ["a real database address in the code", async () => ({ "src/db.ts": '\nexport const url = "postgresql://app:hunter2@db.acme.io:5432/live";\n' }), ["database-address"], /address with a real host/],
  ])("%s", async (_name, changes, expected, message) => {
    const root = await repository(await changes());
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect(exitCode).toBe(1);
    expect(codes(data)).toEqual(expected);
    expect(data.blockers[0].message).toMatch(message);
    expect(data.blockers[0].fix).not.toBe("");
    expect(JSON.stringify(data)).not.toContain("hunter2");
    expect(await snapshot(root)).toEqual(before);
  });

  it("a dirty tree, the default branch, no Git and no commit", async () => {
    const dirty = await repository();
    await write(dirty, { "src/new.ts": "export {};\n", "README.md": "changed\n" });
    expect(codes((await adopt(dirty, "--check")).data)).toEqual(["dirty-tree"]);

    const main = await repository({}, { branch: null });
    expect(codes((await adopt(main, "--check")).data)).toEqual(["default-branch"]);
    git(main, "switch", "--quiet", "--detach");
    expect(codes((await adopt(main, "--check")).data)).toEqual(["default-branch"]);

    // The default branch is what origin says it is, whatever its name.
    const renamed = await repository({}, { branch: "trunk" });
    expect(codes((await adopt(renamed, "--check")).data)).toEqual([]);
    git(renamed, "update-ref", "refs/remotes/origin/trunk", "HEAD");
    git(renamed, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk");
    expect(codes((await adopt(renamed, "--check")).data)).toEqual(["default-branch"]);

    const bare = await repository({}, { branch: null });
    await write(bare, { ".git": null });
    expect(codes((await adopt(bare, "--check")).data)).toEqual(["not-git"]);
    git(bare, "init", "--quiet");
    expect(codes((await adopt(bare, "--check")).data)).toEqual(["no-commits", "dirty-tree"]);
  });

  it("a folder inside a repository", async () => {
    const root = await scratch();
    await write(root, { "api/package.json": await manifest({}), "api/package-lock.json": "{}\n", "api/tsconfig.json": "{}\n", "api/src/index.ts": "process.env.PORT;\n" });
    git(root, "init", "--quiet", "--initial-branch=work");
    commit(root);
    const { data } = await adopt(path.join(root, "api"), "--check");
    const blocker = data.blockers.find((item: { code: string }) => item.code === "several-applications");
    // Not "give the root folder": that has no application of its own to adopt.
    expect(blocker.fix).toContain("git subtree split --prefix=api --branch=api-only");
    const whole = (await adopt(root, "--check")).data.blockers;
    expect(whole).toMatchObject([{ code: "several-applications", message: expect.stringContaining("The Express application is in api."), fix: blocker.fix }]);
  });

  it("several reasons at once, each with what to do, as text", async () => {
    const root = await repository({ "package.json": await manifest({ express: "^4.0.0" }), "prisma/migrations": null }, { branch: null });
    let printed = "";
    const run = runCli(["adopt", "--check", "--project", root], { create: async () => undefined, write: (text) => { printed = text; } });
    await expect(run).rejects.toMatchObject({ exitCode: 1 });
    expect(printed).toContain("cannot be adopted as it is (3 reasons):");
    expect(printed).toContain("1. package.json: The project uses Express 4. Adoption needs Express 5.\n   Upgrade Express to 5 first");
    expect(printed).toContain("git switch -c adopt-praxis");
  });
});

describe("the command line", () => {
  it.each([
    [["--force"], "takes only --check"],
    [["--check=yes"], "takes only --check"],
    [["."], "takes only --check"],
  ])("refuses %j", async (args, message) => {
    const { data, exitCode } = await adopt(await scratch(), ...args);
    expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
    expect(data.error.message).toContain(message);
  });

  it("refuses a folder that is not there", async () => {
    const { data, exitCode } = await adopt(path.join(await scratch(), "nowhere"), "--check");
    expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
  });
});

describe("the MCP tool adopt", () => {
  it("takes the command's inputs and returns its document, blocked or not", async () => {
    const server = createMcpServer();
    const client = new Client({ name: "adopt-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    try {
      const tool = (await client.listTools()).tools.find((item) => item.name === "adopt")!;
      expect(Object.keys(tool.inputSchema.properties!).sort()).toEqual(Object.keys(ADOPT_FLAGS).filter((flag) => flag !== "--json").map((flag) => flag.slice(2)).sort());
      for (const root of [await repository(), await repository({ "package-lock.json": null })]) {
        const response = await client.callTool({ name: "adopt", arguments: { project: root, check: true } });
        expect(response.isError ?? false).toBe(false);
        expect(response.structuredContent).toEqual((await adopt(root, "--check")).data);
      }
      const missing = await client.callTool({ name: "adopt", arguments: { project: "/nowhere/at/all", check: true } });
      expect(missing).toMatchObject({ isError: true, structuredContent: { ok: false, error: { code: "usage" } } });
    } finally {
      await client.close();
    }
  });
});

it("the fixture is the API the tests describe", async () => {
  const root = await repository();
  expect(await read(root, "src/index.ts")).toContain("override: true");
});
