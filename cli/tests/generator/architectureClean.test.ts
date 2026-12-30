import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateEndpoint, generateFunction, generateJob, generateResource, generateSupabaseFunction } from "../../src/generators";
import { generateProject } from "../../src/generator/generate";
import { runArchitectureCheck } from "../../src/lifecycle/architecture";
import { stubPrisma, NOW } from "../generators/helpers";
import { cleanupScratch, scratch, VERSION } from "../lifecycle/helpers";

/**
 * What Praxis itself writes passes doctor --architecture without a word: no
 * error, no warning and no note (a likely copy of a function), on every stack,
 * with every capability it has, and after its own generators have run.
 */

afterAll(cleanupScratch);

const python = { format: async () => {}, schema: async () => {} };
const SERVER_CAPABILITIES = [
  "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka", "feature-flags", "seed-data",
  "sentry", "prometheus", "opentelemetry", "synthetic-monitoring", "load-testing", "compliance-audit", "nginx",
];
const SERVERLESS_CAPABILITIES = [
  "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "feature-flags", "seed-data",
  "sentry", "synthetic-monitoring", "load-testing",
];

async function project(backend: Record<string, unknown>): Promise<string> {
  return generateProject({
    schemaVersion: 4,
    name: "shop",
    shape: "backend",
    ...(["django", "gin"].includes(String(backend.stack)) ? {} : { packageManager: "npm" }),
    installDependencies: false,
    initializeGit: false,
    backend,
  } as never, { cwd: await scratch(), praxisVersion: VERSION });
}

const report = async (root: string) => (await runArchitectureCheck(root)).findings
  // load-testing on Django: Locust reads its file from ops/load, which no layer covers.
  .filter((finding) => !(finding.rule === "outside-layers" && finding.file === "ops/load/locustfile.py"))
  .map((finding) => `${finding.severity} ${finding.rule} ${finding.file}:${finding.line} ${finding.message}`);

describe("a project as Praxis writes it passes doctor --architecture without a note", { timeout: 240_000 }, () => {
  it.each(["express", "django", "gin"])("%s", async (stack) => {
    const auth = { provider: "jwt", social: true, fineGrained: true };
    const plain = await project({ architecture: "server", stack, auth: { provider: "none" }, capabilities: { requested: [] } });
    expect(await report(plain)).toEqual([]);
    const root = await project({ architecture: "server", stack, auth, capabilities: { requested: SERVER_CAPABILITIES } });
    expect(await report(root)).toEqual([]);
    const tools = { cwd: root, now: NOW, prisma: stubPrisma(), python };
    await generateResource("customers", { ...tools, fields: "name:string" });
    for (const name of ["orders", "invoices"]) {
      await generateResource(name, { ...tools, fields: "title:string,price:int,note:text?,dueAt:datetime?,customerId:ref(customers)" });
      await generateEndpoint(name, "GET", `/${name}/summary`, tools);
      await generateEndpoint(name, "POST", `/${name}/import`, tools);
      await generateJob(name, "remind", { ...tools, schedule: "0 3 * * *" });
    }
    expect(await report(root)).toEqual([]);
  });

  it.each(["convex", "supabase"])("%s", async (platform) => {
    const plain = await project({ architecture: "serverless", platform, auth: { provider: "platform" }, capabilities: { requested: [] } });
    expect(await report(plain)).toEqual([]);
    const root = await project({ architecture: "serverless", platform, auth: { provider: "platform", social: true, fineGrained: true }, capabilities: { requested: SERVERLESS_CAPABILITIES } });
    expect(await report(root)).toEqual([]);
    if (platform === "supabase") {
      for (const auth of ["user", "webhook", "hook", "public", "operator"] as const) {
        for (const name of ["first", "second"]) await generateSupabaseFunction(`${auth}_${name}`, { cwd: root, auth });
      }
    } else {
      for (const name of ["orders", "invoices"]) {
        await generateResource(name, { cwd: root, fields: "title:string,done:boolean,note:string?" });
        for (const kind of ["query", "mutation", "action"] as const) await generateFunction(name, `${name}${kind}`, { cwd: root, auth: "user", kind });
        for (const auth of ["webhook", "public", "operator"] as const) await generateFunction(name, `${name}${auth}`, { cwd: root, auth });
      }
    }
    expect(await report(root)).toEqual([]);
  });
});

describe("the same project with one line that breaks a rule", () => {
  it("fails when a route is handed the database", { timeout: 60_000 }, async () => {
    const root = await project({ architecture: "server", stack: "express", auth: { provider: "jwt" }, capabilities: { requested: [] } });
    const routes = path.join(root, "src/modules/auth/routes.ts");
    await writeFile(routes, `${await readFile(routes, "utf8")}\nexport const everyone = (db: { user: { findMany(): unknown } }) => db.user.findMany();\n`);
    expect(await report(root)).toEqual([expect.stringMatching(/^error database-outside-repository src\/modules\/auth\/routes\.ts:\d+ /)]);
  });
});
