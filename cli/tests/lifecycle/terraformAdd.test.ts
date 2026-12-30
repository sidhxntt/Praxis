import { existsSync } from "node:fs";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { addModule } from "../../src/lifecycle/add";
import { formatAddResult } from "../../src/lifecycle/cli";
import { runDoctor } from "../../src/lifecycle/doctor";
import { sha256 } from "../../src/lifecycle/fingerprints";
import { addModuleToConfig } from "../../src/lifecycle/modules";
import { declared, used } from "../../src/lifecycle/terraform";
import { cleanupScratch, generate, VERSION, withoutDecisionHistory } from "./helpers";

/*
 * praxiflow add on a project whose Terraform an earlier Praxis wrote: a file
 * that uses names this Terraform does not have would make Terraform refuse
 * every file, so it is left out and returned as a step.
 */

afterEach(cleanupScratch);

type Cloud = "aws" | "azure" | "gcp";
const options = { praxisVersion: VERSION, install: false };
const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");
const terraform = (cloud: Cloud, shape: object = { shape: "backend" }) => validateConfig({
  schemaVersion: 4, name: "app", ...shape, packageManager: "npm",
  backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, capabilities: { requested: [] }, infrastructure: { kubernetes: true, terraform: cloud } },
});

/** A project with the main.tf, outputs.tf and edge.tf the published 2.5.1 wrote, which nobody edited. */
async function older(cloud: Cloud): Promise<string> {
  const project = await generate(terraform(cloud));
  const prints = JSON.parse(await read(project, "praxis.fingerprints.json")) as { files: Record<string, string> };
  for (const name of ["main.tf", "outputs.tf", "edge.tf"]) {
    const text = await readFile(path.join(__dirname, "fixtures/praxis-2.5.1", `${cloud}.${name}`), "utf8");
    await writeFile(path.join(project, "infra/terraform", name), text);
    prints.files[`infra/terraform/${name}`] = sha256(text);
  }
  await writeFile(path.join(project, "praxis.fingerprints.json"), `${JSON.stringify(prints, null, 2)}\n`);
  return project;
}

const CASES: Array<[Cloud, string, string[], string[]]> = [
  ["aws", "search", ["infra/terraform/search.tf"], ["aws_eks_addon.pod_identity"]],
  ["aws", "object-storage", ["infra/terraform/storage.tf"], ["aws_eks_addon.pod_identity"]],
  ["azure", "redis-cache", ["infra/terraform/cache.tf"], ["local.unique_name", "local.suffix", "azurerm_subnet.private_endpoints"]],
  ["azure", "object-storage", ["infra/terraform/storage.tf"], ["local.compact_name", "local.suffix", "azurerm_subnet.private_endpoints"]],
  ["gcp", "redis-cache", ["infra/terraform/cache.tf"], ["local.short_name", "google_service_networking_connection.private_services", "google_compute_global_address.private_services"]],
];

describe("praxiflow add on the Terraform of an earlier Praxis", { timeout: 120_000 }, () => {
  it.each(CASES)("%s, %s: leaves out what refers to names it does not have, and gives them as a step", async (cloud, capability, left, needed) => {
    const project = await older(cloud);
    const main = await read(project, "infra/terraform/main.tf");
    const result = await addModule(capability, { ...options, cwd: project });

    expect(result.status).toBe("incomplete");
    for (const file of left) {
      expect(existsSync(path.join(project, file))).toBe(false);
      expect(result.changes.map((change) => change.path)).not.toContain(file);
      expect(result.notes.join("\n")).toContain(`left out: ${file}`);
    }
    expect(await read(project, "infra/terraform/main.tf")).toBe(main);

    // What is missing comes first, with what that needs in turn; then the file itself.
    expect(result.steps.map((step) => step.file)).toEqual(["infra/terraform/main.tf", ...left]);
    const [add, create] = result.steps;
    for (const name of needed) expect(add.do).toContain(name);
    expect([...declared(new Map([["main.tf", add.code]])).keys()].sort()).toEqual([...needed].sort());
    expect(create.do).toMatch(/^Create this file\./);
    expect(create.code).toBe((await read(await generate(addModuleToConfig(terraform(cloud), capability).config), left[0])).trimEnd());

    // doctor reports it until the steps are done, and --fix does not write it.
    const errors = async (fix = false) => (await runDoctor({ cwd: project, praxisVersion: VERSION, fix })).findings.filter((item) => item.severity === "error").map((item) => [item.code, item.file]);
    expect(await errors()).toEqual(left.map((file) => ["file-missing", file]));
    await errors(true);
    expect(existsSync(path.join(project, left[0]))).toBe(false);
    await writeFile(path.join(project, add.file), `${main}\n${add.code}\n`);
    await writeFile(path.join(project, create.file), `${create.code}\n`);
    expect(await errors()).toEqual([]);
  });

  it("names the manifest that needs a file left out", async () => {
    const result = await addModule("search", { ...options, cwd: await older("aws") });
    expect(result.steps[1].do).toContain("Deploy k8s/base/elasticsearch.yaml only after it is applied.");
    // Nobody edited these files, so the output does not say so.
    expect(formatAddResult(result, false)).toContain("To do by hand:\n");
  });

  it("leaves main.tf alone when its change needs a variable of a file left out", async () => {
    const project = await older("gcp");
    const main = await read(project, "infra/terraform/main.tf");
    const result = await addModule("disaster-recovery", { ...options, cwd: project });
    expect(await read(project, "infra/terraform/main.tf")).toBe(main);
    expect(result.changes.map((change) => change.path).filter((file) => /^(infra|docs\/disaster)/.test(file))).toEqual([]);
    expect(result.steps.map((step) => step.file)).toEqual([
      "infra/terraform/main.tf", "docs/disaster-recovery.md", "infra/terraform/disaster-recovery.tf", "infra/terraform/main.tf",
    ]);
    expect(result.steps[3]).toMatchObject({ code: '  name   = "app-${var.environment}${var.recovery ? "-rec" : ""}"' });
    expect(result.steps[3].do).toContain('name   = "app-${var.environment}"');
  });

  it("leaves out a recovery guide that names outputs the project does not have", async () => {
    const project = await older("aws");
    const result = await addModule("disaster-recovery", { ...options, cwd: project });
    expect(existsSync(path.join(project, "docs/disaster-recovery.md"))).toBe(false);
    // The Terraform fits, so it is written.
    expect(await read(project, "infra/terraform/main.tf")).toContain("var.recovery");
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].do).toContain("the output database_secret_arn, the output edge_address");
  });

  it("names the folders of a fullstack project, whose Terraform is under backend/", async () => {
    const project = await generate(terraform("azure", { shape: "fullstack", frontend: { framework: "vite", language: "typescript" } }));
    const main = path.join(project, "backend/infra/terraform/main.tf");
    await writeFile(main, await readFile(path.join(__dirname, "fixtures/praxis-2.5.1/azure.main.tf"), "utf8"));
    const result = await addModule("redis-cache", { ...options, cwd: project, dryRun: true });
    expect(result.steps.map((step) => step.file)).toEqual(["backend/infra/terraform/main.tf", "backend/infra/terraform/cache.tf"]);
    expect(result.notes.join("\n")).toContain("take backend/infra/terraform/, backend/k8s/, backend/docs/disaster-recovery.md and backend/.checkov.yaml from a fresh copy");
  });

  it("says the same in a dry run, and writes nothing", async () => {
    const project = await older("azure");
    const before = await withoutDecisionHistory(project);
    const result = await addModule("redis-cache", { ...options, cwd: project, dryRun: true });
    expect(result.steps.map((step) => step.file)).toEqual(["infra/terraform/main.tf", "infra/terraform/cache.tf"]);
    expect(await withoutDecisionHistory(project)).toEqual(before);
  });
});

describe("praxiflow add on today's Terraform", { timeout: 120_000 }, () => {
  it.each(["aws", "azure", "gcp"] as const)("%s: gives every file, as create does", async (cloud) => {
    const project = await generate(terraform(cloud));
    let config = terraform(cloud);
    for (const capability of ["redis-cache", "object-storage", "search", "disaster-recovery"]) {
      expect(await addModule(capability, { ...options, cwd: project })).toMatchObject({ status: "added", steps: [] });
      config = addModuleToConfig(config, capability).config;
    }
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(await generate(config)));
  });

  it("finds a name the project moved to a file of its own", async () => {
    const project = await generate(terraform("azure"));
    const main = path.join(project, "infra/terraform/main.tf");
    const text = await readFile(main, "utf8");
    const subnet = /resource "azurerm_subnet" "private_endpoints" \{[\s\S]*?\n\}\n/.exec(text)![0];
    await writeFile(main, text.replace(subnet, ""));
    expect((await addModule("redis-cache", { ...options, cwd: project, dryRun: true })).steps).toHaveLength(2);
    await writeFile(path.join(project, "infra/terraform/network.tf"), subnet);
    expect(await addModule("redis-cache", { ...options, cwd: project })).toMatchObject({ status: "added", steps: [] });
  });

  it("reads only what Terraform reads: no folder, no editor's lock or hidden copy", async () => {
    const project = await generate(terraform("aws"));
    const folder = path.join(project, "infra/terraform");
    await mkdir(path.join(folder, "old.tf"));
    await symlink("someone@computer.1234", path.join(folder, ".#main.tf"));
    await writeFile(path.join(folder, ".cache.tf"), 'output "cache_address" { value = "redis.internal" }\n');
    expect(await addModule("redis-cache", { ...options, cwd: project })).toMatchObject({ status: "added", steps: [] });
    expect(existsSync(path.join(folder, "cache.tf"))).toBe(true);
  });

  it("leaves out a file that declares what the project has already", async () => {
    const project = await generate(terraform("aws"));
    await mkdir(path.join(project, "infra/terraform"), { recursive: true });
    await writeFile(path.join(project, "infra/terraform/redis.tf"), 'output "cache_address" { value = "redis.internal" }\n');
    const result = await addModule("redis-cache", { ...options, cwd: project });
    expect(result.status).toBe("incomplete");
    expect(existsSync(path.join(project, "infra/terraform/cache.tf"))).toBe(false);
    expect(result.steps).toEqual([expect.objectContaining({ file: "infra/terraform/cache.tf", do: expect.stringContaining("the output cache_address, which this project's Terraform has already") })]);
  });
});

describe("the names in Terraform", () => {
  const FILE = "infra/terraform/main.tf";
  const text = [
    "# var.commented",
    "/* resource \"a_b\" \"commented\" {} */",
    "locals { short = var.one }",
    "locals {",
    "  # About tags.",
    "  tags = {",
    "    inner = \"}\"",
    "  }",
    "  url = \"https://x/${local.host}/$${var.literal}\" # local.also_commented",
    "}",
    "data \"aws_iam_policy_document\" \"doc\" {",
    "  statement { actions = [\"var.quoted\"] }",
    "}",
    "resource \"aws_vpc\" \"this\" {",
    "  provider = aws.dr",
    "  policy   = <<-EOT",
    "    { var.plain ${data.aws_iam_policy_document.doc.json}",
    "  EOT",
    "}",
    "provider \"aws\" {",
    "  alias = \"dr\"",
    "}",
    "output \"id\" { value = one(aws_vpc.this[*].id) }",
    "",
  ].join("\n");

  it("are read from blocks and locals, not from comments, strings or heredocs", () => {
    const names = declared(new Map([[FILE, text]]));
    expect([...names.keys()]).toEqual([
      "local.short", "local.tags", "local.url", "data.aws_iam_policy_document.doc", "aws_vpc.this", "provider.aws.dr", "output.id",
    ]);
    expect(names.get("local.tags")![0].text).toBe("locals {\n  # About tags.\n  tags = {\n    inner = \"}\"\n  }\n}\n");
    expect([...used(FILE, text)].sort()).toEqual(["aws_vpc.this", "data.aws_iam_policy_document.doc", "local.host", "provider.aws.dr", "var.one"]);
  });
});
