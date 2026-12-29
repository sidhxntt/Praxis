import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addModule, AddConflictError } from "../../src/lifecycle/add";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { runDoctor } from "../../src/lifecycle/doctor";
import { composeHas, composeNames, fittedAddition, placed, wiredInOwnWords } from "../../src/lifecycle/wiring";
import { cleanupScratch, flowConfig, generate, scratch, VERSION } from "./helpers";

/* add on a generated project whose owner rewrote the lines a module changes, and the pieces of wiring.ts. */

afterEach(cleanupScratch);

const options = { praxisVersion: VERSION, install: false };

async function edit(root: string, file: string, from: string | RegExp, to: string): Promise<void> {
  const target = path.join(root, file);
  const text = await readFile(target, "utf8");
  const next = text.replace(from, () => to);
  expect(next, `${file}: ${String(from)}`).not.toBe(text);
  await writeFile(target, next);
}

describe("add on a generated project with rewritten files", () => {
  it("returns a step for the command of a rewritten Dockerfile, and doctor waits for it", async () => {
    const project = await generate(flowConfig());
    await edit(project, "Dockerfile", `CMD ["dist/server.js"]`, `CMD ["--enable-source-maps", "dist/server.js"]`);
    const result = await addModule("opentelemetry", { ...options, cwd: project });
    expect(result.status).toBe("incomplete");
    expect(result.steps).toEqual([expect.objectContaining({ file: "Dockerfile", module: "capability.opentelemetry", code: expect.stringContaining('"--import", "./dist/instrumentation.js"') })]);
    const left = async () => (await runDoctor({ cwd: project, praxisVersion: VERSION })).findings.filter((finding) => finding.severity === "error");
    expect(await left()).toEqual([expect.objectContaining({ code: "wiring-missing", file: "Dockerfile", fix: expect.stringContaining("./dist/instrumentation.js") })]);
    await edit(project, "Dockerfile", `CMD ["--enable-source-maps", "dist/server.js"]`, `CMD ["--enable-source-maps", "--import", "./dist/instrumentation.js", "dist/server.js"]`);
    expect(await left()).toEqual([]);
  }, 60_000);

  it("prints the steps, and says the module is not complete", async () => {
    const project = await generate(flowConfig());
    await edit(project, "src/app.ts", "  app.use(errorHandler({ logger, isProduction: config.isProduction }));", "  app.use(ourErrors(logger));");
    const output: string[] = [];
    const io = { cwd: project, praxisVersion: VERSION, write: (text: string) => { output.push(text); } } as Parameters<typeof runLifecycleCommand>[2];
    expect(await runLifecycleCommand("add", ["sentry", "--dry-run"], io)).toBe(0);
    expect(output[0]).toContain("Left for you to do afterwards");
    expect(await runLifecycleCommand("add", ["sentry", "--no-install"], io)).toBe(1);
    expect(output[1]).toContain("1. src/app.ts");
    expect(output[1]).toContain("   |   app.use(reportServerErrors());");
    expect(output[1]).toContain("capability.sentry is not complete until the steps above are done.");
  }, 60_000);

  it("fits a Compose file with anchors, and refuses one it cannot read", async () => {
    const project = await generate(flowConfig());
    const file = path.join(project, "docker-compose.yml");
    const original = await readFile(file, "utf8");
    // The API's port comes from an anchor, as many projects write it.
    const api = /^ {2}api:\n(?: {4}.*\n| *#.*\n)+/m.exec(original)![0];
    const own = `x-api: &api\n  ports: ["127.0.0.1:3000:3000"]\n\n${original.replace(api, api.replace("  api:\n", "  api:\n    <<: *api\n").replace(/^ {4}ports:\n(?: {6}.*\n)+/m, "").replace(/^ {6}PORT: .*\n/m, ""))}`;
    await writeFile(file, own);
    await addModule("nginx", { ...options, cwd: project });
    expect(await readFile(path.join(project, "ops/nginx.conf"), "utf8")).toContain("server api:3000;");

    await writeFile(file, own.replace("services:\n", "services: !reset\n"));
    const failed = addModule("search", { ...options, cwd: project });
    await expect(failed).rejects.toBeInstanceOf(AddConflictError);
    await expect(failed).rejects.toThrow(/docker-compose\.yml cannot be read: .*capability\.search changes it/s);
  }, 60_000);

  it("finds its wiring in code the project's formatter rewrote, and misses what is really gone", async () => {
    const project = await generate(flowConfig());
    await edit(project, "src/server.ts", "export async function main", "// Ours.\nexport async function main");
    await addModule("feature-flags", { ...options, cwd: project });
    await addModule("search", { ...options, cwd: project });
    const wiring = async () => (await runDoctor({ cwd: project, praxisVersion: VERSION })).findings.filter((finding) => finding.code === "wiring-missing" && finding.severity === "error").map((finding) => finding.file);
    for (const file of ["src/server.ts", "src/config/index.ts", "test/support/env.ts"]) {
      const target = path.join(project, file);
      const text = await readFile(target, "utf8");
      // Single quotes, no semicolons, and calls on several lines.
      await writeFile(target, text.replace(/"([^"'\n]*)"/g, "'$1'").replace(/;$/gm, "").replace(/^( *)(.*\()(\{ .* \})\)$/gm, "$1$2\n$1  $3,\n$1)"));
    }
    expect(await wiring()).toEqual([]);
    await edit(project, "src/server.ts", /^.*createSearch\(config\.search.*\n/m, "");
    expect(await wiring()).toEqual(["src/server.ts"]);
  }, 60_000);

  it("gives the worker of an edited Compose file the variables of a module added later", async () => {
    const project = await generate(flowConfig());
    await addModule("background-jobs", { ...options, cwd: project });
    await edit(project, "docker-compose.yml", "services:\n", "services:\n  # Ours.\n");
    const result = await addModule("object-storage", { ...options, cwd: project });
    expect(result.steps).toEqual([]);
    const worker = /^ {2}worker:\n(?: {4}.*\n)+/m.exec(await readFile(path.join(project, "docker-compose.yml"), "utf8"))![0];
    expect(worker).toContain("S3_BUCKET: praxis");
    expect((await runDoctor({ cwd: project, praxisVersion: VERSION })).findings.filter((finding) => finding.severity === "error")).toEqual([]);
  }, 60_000);

  it("names the line to put back when an anchor is gone, and refuses a model that is there already", async () => {
    const project = await generate(flowConfig());
    await edit(project, "prisma/schema.prisma", "// @praxis:models", "// @praxis:models\nmodel AuditEvent {\n  id String @id\n}");
    await expect(addModule("compliance-audit", { ...options, cwd: project })).rejects.toThrow(/prisma\/schema\.prisma has the model AuditEvent/);
    await edit(project, "src/server.ts", "  // @praxis:platform\n", "");
    const failure = addModule("sentry", { ...options, cwd: project });
    await expect(failure).rejects.toBeInstanceOf(AddConflictError);
    await expect(failure).rejects.toThrow('The project needs the line "// @praxis:platform" there exactly once');
  }, 60_000);
});

describe("wiring", () => {
  it("writes lists where the project's Compose file has lists, and keeps what it has", async () => {
    const root = await scratch();
    await writeFile(path.join(root, "docker-compose.yml"), [
      "services:", "  web:", "    environment:", "      - NODE_ENV=production", "      - REDIS_URL=redis://cache:6379", "    depends_on:", "      - db", "  db:", "    image: postgres:16", "",
    ].join("\n"));
    const names = (await composeNames(root, undefined, { service: "web" }))!;
    const kept: string[] = [];
    const note = (name: string) => { kept.push(name); };
    expect(fittedAddition('      REDIS_URL: redis://redis:6379/0\n      SMTP_PORT: "1025"\n', names, note)).toBe("      - SMTP_PORT=1025\n");
    expect(fittedAddition("      redis:\n        condition: service_healthy\n", names, note)).toBe("      - redis\n");
    expect(kept).toEqual(["REDIS_URL"]);
    expect(composeHas("      REDIS_URL: redis://redis:6379/0\n", names)).toBe(true);
    expect(composeHas("  redis:\n    image: redis:8\n", names)).toBe(false);
  });

  it("puts imports after the last import and volumes under volumes, and leaves the rest to a person", () => {
    const source = 'import { a } from "a";\nimport {\n  b,\n} from "b";\n\na(b);\n';
    expect(placed("src/app.ts", source, 'import x from "x";\n', 'import x from "x";\nimport { c } from "c";\n')).toBe('import { a } from "a";\nimport {\n  b,\n} from "b";\nimport { c } from "c";\n\na(b);\n');
    expect(placed("docker-compose.yml", "services:\n  db:\n    image: x\n", "volumes:\n  postgres-data:", "volumes:\n  postgres-data:\n  redis-data:")).toBe("services:\n  db:\n    image: x\nvolumes:\n  redis-data:\n");
    expect(placed("src/app.ts", source, "  app.use(x);\n", "  app.use(x);\n  app.use(y);\n")).toBeUndefined();
  });

  it("sees a change written in the project's own words, and not its import alone", () => {
    const patch = { find: "  app.use(old());\n", replacement: "  app.use(report());\n  app.use(old());\n" };
    const imported = 'import { report } from "./report.js";\n';
    expect(wiredInOwnWords("src/app.ts", `${imported}app.use(mine());\n`, patch, [])).toBe(false);
    expect(wiredInOwnWords("src/app.ts", `${imported}// report\napp.use(mine());\n`, patch, [])).toBe(false);
    expect(wiredInOwnWords("src/app.ts", `${imported}app.use(report(), mine());\n`, patch, [])).toBe(true);
    // Two patches of one module need the name twice.
    const type = { find: "  extra?: X;\n", replacement: "  report?: X;\n  extra?: X;\n" };
    expect(wiredInOwnWords("src/app.ts", "interface D { report?: X }\n", patch, [type])).toBe(false);
  });
});
