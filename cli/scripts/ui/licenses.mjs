import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * The licences of what the built pages (cli/gallery-app) hold: minified code
 * loses its notices, so they ship as a text beside it. The packages are the
 * page's direct ones and everything those need at run time; a text several
 * packages share is printed once.
 */

const BUNDLED = ["class-variance-authority", "cn", "lucide-react", "next", "radix-ui", "react", "react-dom", "recharts"];
/** Next's own dependencies build and serve pages; only its client code is in the bundle. */
const LEAF = new Set(["next"]);

function find(name, from) {
  for (let folder = from; ; folder = path.dirname(folder)) {
    const candidate = path.join(folder, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    if (folder === path.dirname(folder)) return null;
  }
}

export async function thirdPartyLicenses(cliRoot) {
  const seen = new Map();
  const visit = async (name, from) => {
    const folder = find(name, from);
    // An optional peer nobody installed is not in the bundle either.
    if (!folder || seen.has(folder)) return;
    const manifest = JSON.parse(await readFile(path.join(folder, "package.json"), "utf8"));
    const file = (await readdir(folder)).sort().find((entry) => /^licen[cs]e(\.|$)/i.test(entry));
    seen.set(folder, { id: `${manifest.name} ${manifest.version}`, license: manifest.license ?? "see its text", text: file ? (await readFile(path.join(folder, file), "utf8")).trim() : "" });
    if (LEAF.has(name)) return;
    for (const dependency of Object.keys(manifest.dependencies ?? {}).filter((item) => !item.startsWith("@types/"))) await visit(dependency, folder);
  };
  for (const name of BUNDLED) await visit(name, cliRoot);
  const groups = new Map();
  const add = (id, license, written) => {
    // Some packages write CRLF; Git would change the committed file.
    const text = written.replace(/\r\n/g, "\n");
    const key = `${license}\n${text.replace(/\s+/g, " ")}`;
    groups.set(key, { license, text, ids: [...groups.get(key)?.ids ?? [], id] });
  };
  add("shadcn/ui (components/ui)", "MIT", (await readFile(path.join(cliRoot, "gallery-app/components/ui/LICENSE.txt"), "utf8")).trim());
  add("Geist (the typeface)", "OFL-1.1", (await readFile(path.join(cliRoot, "gallery-app/app/fonts/LICENSE.txt"), "utf8")).trim());
  for (const { id, license, text } of [...seen.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) add(id, license, text);
  return `Third-party software in the pages Praxis opens on your own machine\n\n${[...groups.values()]
    .map(({ ids, license, text }) => `${"=".repeat(72)}\n${ids.join(", ")}\nLicence: ${license}\n\n${text || "The package has no licence file of its own."}\n`).join("\n")}`;
}
