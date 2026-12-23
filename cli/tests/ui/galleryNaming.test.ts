import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * The hero gallery is one product's page: "Praxis" (spec F4). Both the
 * source (cli/gallery-app) and the bundle the package ships
 * (templates/ui.catalog/gallery, built by `npm run ui:gallery`) must be free
 * of the retired names, so a stale bundle fails here too.
 */

const cliRoot = path.resolve(__dirname, "../..");
const RETIRED = /Praxis[ -]?(Flow|Pro)\b/;

function textFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const full = path.join(directory, entry);
    if (statSync(full).isDirectory()) return ["node_modules", ".next", "out", "previews", "live"].includes(entry) ? [] : textFiles(full);
    return /\.(html|js|css|tsx?|json)$/.test(entry) ? [full] : [];
  });
}

describe("hero gallery naming", () => {
  it.each([["the source", "gallery-app"], ["the shipped bundle", "templates/ui.catalog/gallery"]])("%s names Praxis only", (_label, folder) => {
    const files = textFiles(path.join(cliRoot, folder));
    expect(files.length).toBeGreaterThan(2);
    const offenders = files.filter((file) => RETIRED.test(readFileSync(file, "utf8"))).map((file) => path.relative(cliRoot, file));
    expect(offenders).toEqual([]);
  });

  it("titles the shipped page after the product", () => {
    expect(readFileSync(path.join(cliRoot, "templates/ui.catalog/gallery/index.html"), "utf8")).toContain("<title>Choose a Praxis landing page</title>");
  });
});
