import { cp, rename } from "node:fs/promises";
import path from "node:path";
import { FIXTURES as SHARED, read, repository, scratch, write } from "../../helpers";

/*
 * The two shapes of an Express backend with its frontend: a shop with the
 * flat Express API in server/ and a React site in web/, and the same two in
 * one package, where Express also serves the site.
 */

export const FIXTURES = path.resolve(__dirname, "fixtures");

type Changes = Readonly<Record<string, string | null>>;
type Json = Record<string, any>;
export const json = async (root: string, file: string): Promise<Json> => JSON.parse(await read(root, file)) as Json;
export const text = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const LOCK = "{}\n";

/** server/ and web/ with a lockfile each, as files in a folder. */
async function shopFiles(): Promise<string> {
  const folder = path.join(await scratch("praxis-adopt-web-"), "shop");
  await cp(path.join(FIXTURES, "shop"), folder, { recursive: true });
  await cp(path.join(SHARED, "express-flat"), path.join(folder, "server"), { recursive: true });
  await cp(path.join(FIXTURES, "web"), path.join(folder, "web"), { recursive: true });
  await write(folder, {
    "server/.github": null,
    "server/package-lock.json": LOCK,
    "web/package-lock.json": LOCK,
    ".gitignore": "node_modules\ndist\n.env\nserver/src/db/client\n",
  });
  return folder;
}

interface Options {
  branch?: string | null;
  /** Install at the root, with one lockfile. */
  workspace?: boolean;
  /** The folder of a larger repository the shop is in. */
  folder?: string;
}

/** The shop as a committed repository on a branch of its own. */
export async function shop(changes: Changes = {}, { workspace, folder, branch }: Options = {}): Promise<string> {
  const fixture = await shopFiles();
  if (workspace) await write(fixture, { "server/package-lock.json": null, "web/package-lock.json": null, "package-lock.json": LOCK, "package.json": text({ name: "shop", private: true, workspaces: ["server", "web"] }) });
  await write(fixture, changes);
  return repository({}, { fixture, folder, branch });
}

/** One package with both: Express in src/, the site in client/, built to dist/client, which Express serves. */
export async function onePackage(changes: Changes = {}, options: Pick<Options, "branch"> = {}): Promise<string> {
  const folder = await shopFiles();
  const [server, web] = [await json(folder, "server/package.json"), await json(folder, "web/package.json")];
  const single = path.join(path.dirname(folder), "single");
  await rename(path.join(folder, "server"), single);
  for (const file of ["index.html", "src", "public", "tsconfig.json"]) await cp(path.join(folder, "web", file), path.join(single, "client", file), { recursive: true });
  const { typescript: _own, ...devDependencies } = web.devDependencies;
  await write(single, {
    "package.json": text({
      ...server,
      name: "shop",
      scripts: { ...server.scripts, build: "prisma generate && tsc && vite build" },
      dependencies: { ...server.dependencies, ...web.dependencies },
      devDependencies: { ...server.devDependencies, ...devDependencies },
    }),
    "client/tsconfig.json": text({ ...(await json(folder, "web/tsconfig.json")), include: ["src"] }),
    "vite.config.ts": `import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist/client", emptyOutDir: true },
  server: { proxy: { "/api": "http://localhost:3000" } },
});
`,
    "src/app.ts": (await read(single, "src/app.ts"))
      .replace('import express from "express";\n', 'import path from "node:path";\nimport express from "express";\n')
      .replace("app.use(errorHandler);\n", `
// The site. Its pages all are index.html.
app.use(express.static("dist/client", { index: false }));
app.get(["/", "/login"], (_req, res) => {
  res.sendFile(path.resolve("dist/client/index.html"));
});
app.use(errorHandler);
`),
    ".gitignore": "node_modules\ndist\n.env\nsrc/db/client\n",
    ...changes,
  });
  return repository({}, { fixture: single, ...options });
}
