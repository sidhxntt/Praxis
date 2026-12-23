import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import { praxisVersion } from "../../src/config/record";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig } from "../../src/config/schema";
import { cleanupScratch, scratch } from "./helpers";

afterEach(cleanupScratch);

const templatesRoot = path.resolve(__dirname, "../../templates");

describe("praxis.config.json is part of the composer's atomic step", () => {
  it("writes the intent record, not the in-memory config, before the rename", async () => {
    const root = await scratch();
    const config = quickConfig("acme");
    config.installDependencies = false;
    const destination = path.join(root, "acme");
    await composeProject(config, resolveModules(config), { templatesRoot, destination });

    const record = JSON.parse(await readFile(path.join(destination, "praxis.config.json"), "utf8"));
    expect(record).toMatchObject({ schemaVersion: 4, praxisVersion: praxisVersion(), name: "acme", shape: "fullstack" });
    expect(record).not.toHaveProperty("installDependencies");
    expect(record).not.toHaveProperty("initializeGit");
  });

  it("writes the record it is given", async () => {
    const root = await scratch();
    const config = quickConfig("acme");
    const destination = path.join(root, "acme");
    await composeProject(config, resolveModules(config), {
      templatesRoot,
      destination,
      record: { schemaVersion: 3, praxisVersion: "1.2.3", name: "acme" },
    });
    expect(JSON.parse(await readFile(path.join(destination, "praxis.config.json"), "utf8")))
      .toEqual({ schemaVersion: 3, praxisVersion: "1.2.3", name: "acme" });
  });
});
