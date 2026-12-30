import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runCli } from "../../../../src/cli/run";
import { adopt, cleanupScratch, read, scratch, snapshot, write } from "../../helpers";
import { json, onePackage, shop, text } from "./helpers";

/*
 * praxiflow adopt --check on an Express backend with a frontend: what it
 * finds, what it refuses, and which repositories it leaves to Express alone.
 */

afterAll(cleanupScratch);

const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((blocker) => blocker.code);
const PHONE = { "mobile/pubspec.yaml": "name: orders_app\n", "mobile/lib/main.dart": "void main() {}\n" };
const configuration = { schemaVersion: 4, name: "shop", shape: "fullstack", frontend: { framework: "vite" }, backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" };
const configFile = async (config: object = configuration) => {
  const folder = await scratch();
  await write(folder, { "adopt.json": text(config) });
  return path.join(folder, "adopt.json");
};

describe("an Express backend and its frontend in two folders", () => {
  it("is one project: both are read, and nothing is written", async () => {
    const root = await shop();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, blockers: data.blockers }).toEqual({ exitCode: 0, blockers: [] });
    expect(await snapshot(root)).toEqual(before);
    expect(data.detected).toMatchObject({
      stack: "express-web", folder: null, backend: "server", install: "apart", packageManager: "npm",
      app: { entry: "src/index.ts", start: "npm run start", portVariable: "PORT", postgresImage: "postgres:16-alpine" },
      environment: ["DATABASE_URL", "JWT_SECRET", "PORT"],
      frontend: {
        folder: "web", framework: "vite", version: "^19.2.0", language: "typescript", build: "npm run build", output: "dist", environment: ["VITE_API_URL"],
        pages: ["/", "/login"],
        requests: ["GET /api/orders", "POST /api/login", "POST /api/orders/:value/close"],
      },
    });
    expect(data.detected.routes).toHaveLength(8);
    expect(data.detected.routes.find((route: { path: string }) => route.path === "/health").source).toBe("server/src/app.ts:11");
    // Everything that names one of the folders.
    expect(data.detected.deployment).toEqual([".github/workflows/checks.yml", "Makefile", "netlify.toml", "server/Dockerfile", "server/docker-compose.yml"]);
    expect(data.config).toMatchObject({ shape: "fullstack", frontend: { framework: "vite", language: "typescript" }, backend: { stack: "express", auth: { provider: "none" } } });
    expect(data.notes).toEqual([expect.stringMatching(/--project server adopts the backend alone/)]);

    // The new files are beside the backend, where it is now. The frontend gets none, now or later.
    expect(data.changes.files).toContain("server/src/platform/database.ts");
    expect(data.changes.files).toContain("server/prisma/migrations/20300114083001_idempotency_keys/migration.sql");
    expect(data.changes.files.filter((file: string) => !/^server\/(src\/(config|platform|http)\/|openapi\/|prisma\/migrations\/2030)/.test(file))).toEqual([]);
    const later = new Map(data.changes.later.map((item: { path: string }) => [item.path, item]));
    expect(later.get("server/src/app.ts")).toMatchObject({ stage: 3, reason: expect.stringContaining("has its own") });
    expect(later.get("AGENTS.md")).toMatchObject({ stage: 4 });
    expect([...later.keys()].filter((file) => /^(frontend|web|e2e|\.claude|\.github)\/|^package\.json/.test(file as string))).toEqual([]);
  });

  it("is described as text, with the command that starts it", async () => {
    let printed = "";
    await runCli(["adopt", "--check", "--project", await shop()], { create: async () => undefined, write: (written) => { printed = written; } });
    expect(printed).toMatch(/Express 5\.3\.0, Prisma 7\.10\.1, TypeScript \^6\.0\.3 in server\/, React with Vite in web\/, npm\nThe backend starts from src\/index\.ts\. Found by reading the code: 8 routes, 3 migrations, 2 pages and 3 requests of the frontend\./);
    expect(printed).toContain("and to server/package.json: ");
  });

  it("may be a workspace with one lockfile, or a folder of a larger repository", async () => {
    const workspace = (await adopt(await shop({}, { workspace: true }), "--check")).data;
    expect(workspace.blockers).toEqual([]);
    expect(workspace.detected).toMatchObject({ install: "workspace", backend: "server", packageManager: "npm" });
    // Its workspace says that the two belong together, whatever else is there.
    expect((await adopt(await shop(PHONE, { workspace: true }), "--check")).data.ok).toBe(true);
    const inside = (await adopt(await shop({}, { folder: "apps/shop" }), "--check")).data;
    expect(inside.blockers).toEqual([]);
    expect(inside.detected).toMatchObject({ folder: "apps/shop", backend: "server" });
  });

  it("asks for a test of the pages when the backend serves them without a route", async () => {
    const app = (await read(await shop(), "server/src/app.ts")).replace("app.use(errorHandler);\n", 'app.use(express.static(new URL("../../web/dist", import.meta.url).pathname));\napp.use(errorHandler);\n');
    const root = await shop({ "server/src/app.ts": app });
    const { data } = await adopt(root);
    expect(data.detected.routes[0]).toEqual({ method: "GET", path: "/", source: "server/src/app.ts:23" });
    expect(await json(root, "praxis.adoption.json")).toMatchObject({ apiPrefix: "/api" });
    // Files of the API's own are no pages.
    const own = await shop({ "server/src/app.ts": app.replace("../../web/dist", "../public") });
    expect((await adopt(own, "--check")).data.detected.routes).toHaveLength(8);
  });

  it("notes a request that no route answers", async () => {
    const root = await shop({ "web/src/reports.ts": 'export const daily = () => fetch("/api/reports/daily", { method: "PUT" });\n' });
    expect((await adopt(root, "--check")).data.notes.join("\n")).toContain("The frontend asks for PUT /api/reports/daily, and no route");
  });
});

describe("a repository that also holds other projects", () => {
  it("is left alone until a person asks for the two together, and says how", async () => {
    const root = await shop(PHONE);
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toMatchObject([{ code: "several-applications", fix: "Give its folder: praxiflow adopt --check --project server." }]);
    expect(data.notes).toEqual([expect.stringMatching(/^server\/ and web\/ can also be adopted together.*mobile\/ and every other folder stay as they are.*--check --config <file> here: \{/)]);

    // The configuration it gives is the one that is taken.
    const given = JSON.parse(/here: (\{.*\})$/.exec(data.notes[0])![1]);
    expect(given).toMatchObject({ shape: "fullstack", frontend: { framework: "vite" } });
    const file = await configFile(given);
    const asked = (await adopt(root, "--check", "--config", file)).data;
    expect(asked.blockers).toEqual([]);
    expect(asked.detected).toMatchObject({ stack: "express-web", backend: "server", frontend: { folder: "web" } });

    // Once started, it goes on without the file.
    expect((await adopt(root, "--config", file)).data).toMatchObject({ ok: true, stage: "behaviour", files: ["praxis.adoption.json"] });
    expect((await adopt(root, "--next")).data.blockers).toMatchObject([{ code: "dirty-tree" }]);
  });

  it("adopts the backend alone with --project, as before", async () => {
    const { data } = await adopt(path.join(await shop(), "server"), "--check");
    expect(data).toMatchObject({ ok: true, blockers: [], notes: [], config: { shape: "backend" }, detected: { folder: "server" } });
    expect(data.detected).not.toHaveProperty("stack");
  });

  it("says nothing of a phone app in React Native, or of a frontend Praxis has not", async () => {
    const native = await shop({ "web": null, "app/package.json": '{"dependencies":{"react-native":"0.82.0","react-dom":"19.2.0"}}\n' });
    expect((await adopt(native, "--check")).data).toMatchObject({ blockers: [{ code: "several-applications" }], notes: [] });
    const svelte = await shop({ ...PHONE, "web/package.json": '{"dependencies":{"svelte":"5.0.0","vite":"8.0.0"}}\n' });
    expect((await adopt(svelte, "--check")).data.notes).toEqual([]);
  });
});

describe("one package with both", () => {
  it("is read as a backend and a frontend", async () => {
    const root = await onePackage();
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({
      backend: "", install: "one-package", app: { entry: "src/index.ts" }, environment: ["DATABASE_URL", "JWT_SECRET", "PORT"],
      frontend: { folder: "", build: "vite build", output: "dist/client", environment: ["VITE_API_URL"], pages: ["/", "/login"], requests: ["GET /api/orders", "POST /api/login", "POST /api/orders/:value/close"] },
    });
    expect(data.detected.routes.map((route: { method: string; path: string }) => `${route.method} ${route.path}`)).toEqual(expect.arrayContaining(["GET /", "GET /login", "GET /api/orders"]));
    // The new files have a folder of their own, so nothing of the package compiles them; the migration is with the others.
    expect(data.changes.files).toContain("backend/src/config/index.ts");
    expect(data.changes.files).toContain("prisma/migrations/20300114083001_idempotency_keys/migration.sql");
    expect(data.changes.files.filter((file: string) => !/^(backend\/|prisma\/migrations\/2030)/.test(file))).toEqual([]);
  });

  it("names the files both use", async () => {
    const root = await onePackage({ "src/shared/limits.ts": "export const MOST = 100;\n" });
    await write(root, { "client/src/limits.ts": 'export { MOST } from "../../src/shared/limits";\n', "client/src/main.tsx": `import "./limits";\n${await read(root, "client/src/main.tsx")}`, "src/index.ts": `import "./shared/limits.js";\n${await read(root, "src/index.ts")}` });
    expect((await adopt(root, "--check")).data.notes.join("\n")).toContain("The backend and the frontend both import src/shared/limits.ts. They become two packages");
  });

  it("puts the API under its own prefix, whatever pages Express serves", async () => {
    const root = await onePackage();
    expect((await adopt(root)).data.ok).toBe(true);
    expect(await json(root, "praxis.adoption.json")).toMatchObject({ apiPrefix: "/api", layout: { backend: "", install: "one-package" }, frontend: { environment: { VITE_API_URL: "" }, accepted: [] } });
  });
});

describe("what it refuses", () => {
  const web = async (change: (manifest: Record<string, any>) => void) => {
    const root = await shop();
    const manifest = await json(root, "web/package.json");
    change(manifest);
    return { "web/package.json": text(manifest) };
  };
  it.each<[string, () => Promise<Record<string, string | null>>, string, RegExp]>([
    ["a frontend in Svelte", () => web((item) => { item.dependencies = { svelte: "^5.0.0" }; }), "frontend-framework", /Svelte.*Next\.js, Vite with React, Vue, Astro and Angular/],
    ["React without Vite", () => web((item) => { delete item.devDependencies.vite; }), "frontend-framework", /React without Vite/],
    ["no lockfile of the frontend", async () => ({ "web/package-lock.json": null }), "no-lockfile", /no lockfile in web\//],
    ["two package managers", async () => ({ "web/package-lock.json": null, "web/yarn.lock": "\n" }), "package-managers", /server\/ is installed with npm and web\/ with yarn/],
    ["a folder that is taken", async () => ({ "frontend/index.html": "<p>old</p>\n" }), "folder-taken", /look for the frontend in frontend\/\. It is in web\//],
    ["an old backend", async () => ({ "server/package.json": (await read(await shop(), "server/package.json")).replace("^5.3.0", "^4.21.0") }), "express-version", /Express 4/],
    ["a table of its own for idempotency keys", async () => ({ "server/prisma/schema.prisma": 'datasource db {\n  provider = "postgresql"\n}\n\nmodel Replay {\n  id Int @id\n\n  @@map("idempotency_keys")\n}\n' }), "idempotency-table", /idempotency_keys/],
    ["code of the backend from beside it", async () => ({ "shared/price.ts": "export const price = 1;\n", "server/src/price.ts": 'export { price } from "../../shared/price.js";\n' }), "outside-code", /server\/ uses files outside itself/],
    ["a database address in the frontend", async () => ({ "web/src/db.ts": 'export const url = "postgresql://app:hunter2@db.acme.io:5432/live";\n' }), "database-address", /address with a real host/],
  ])("%s", async (_name, changes, code, message) => {
    const root = await shop(await changes());
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, codes: codes(data) }).toEqual({ exitCode: 1, codes: [code] });
    expect(data.blockers[0].message).toMatch(message);
    expect(data.blockers[0].fix).not.toBe("");
    expect(JSON.stringify(data)).not.toContain("hunter2");
  });

  it("two backends or two frontends, and more packages in the workspace", async () => {
    const admin = { "admin/package.json": '{"dependencies":{"next":"16.0.0"}}\n' };
    expect((await adopt(await shop(admin), "--check")).data.blockers).toMatchObject([{ code: "several-applications", fix: expect.stringContaining("--project server") }]);
    const asked = (await adopt(await shop(admin), "--check", "--config", await configFile())).data;
    expect(asked.blockers).toMatchObject([{ code: "several-applications", message: expect.stringContaining("2 frontends (web, admin)"), fix: expect.stringContaining("--project server") }]);
    const more = await shop({ "packages/ui/package.json": "{}\n", "package.json": text({ name: "shop", workspaces: ["server", "web", "packages/*"] }) }, { workspace: true });
    expect((await adopt(more, "--check")).data.blockers).toMatchObject([{ code: "several-applications", message: expect.stringContaining("more packages: packages/ui") }]);
  });

  it("a configuration that describes something else", async () => {
    const root = await shop();
    for (const [config, message] of [
      [{ ...configuration, frontend: undefined, shape: "backend" }, "shape \"fullstack\""],
      [{ ...configuration, frontend: { framework: "next" } }, "says the frontend is next, and the project's is vite"],
      [{ ...configuration, backend: { ...configuration.backend, auth: { provider: "jwt" } } }, "with praxiflow add"],
      [{ ...configuration, packageManager: "pnpm" }, "lockfile is npm's"],
    ] as const) {
      const { data, exitCode } = await adopt(root, "--config", await configFile(config));
      expect({ exitCode, code: data.error?.code }, message).toEqual({ exitCode: 2, code: "usage" });
      expect(data.error.message).toContain(message);
    }
  });
});
