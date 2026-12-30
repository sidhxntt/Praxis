import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildFindings, builtFiles, outputFolders, recordBuild } from "../../../../src/adopt/stacks/express-web/build";
import { frameworkOf, pagesOf, readFrontend, requestsOf } from "../../../../src/adopt/stacks/express-web/frontend";
import { screens } from "../../../../src/adopt/stacks/express-web/project";
import { withoutPaths } from "../../../../src/adopt/stacks/express-web/same";
import { installFolders } from "../../../../src/lifecycle/tree";
import { loadVerifyProject } from "../../../../src/verify/project";
import { resolveCommand } from "../../../../src/verify/commands";
import { dependenciesStep } from "../../../../src/verify/steps/static";
import type { VerifyContext } from "../../../../src/verify/types";
import { cleanupScratch, scratch, write } from "../../helpers";

/* What is read of a frontend, whatever its framework, and what the shared commands do with two installs. */

afterAll(cleanupScratch);

const files = (...entries: Array<[string, string?]>) => new Map(entries.map(([file, text]) => [file, text ?? ""]));

it("empties and reads only folders of the copy, whatever a setting names", () => {
  expect(outputFolders("/copy", "frontend", ["dist", "../backend/public", "dist"])).toEqual(["/copy/frontend/dist", "/copy/backend/public"]);
  expect(outputFolders("/copy", "frontend", [".", "..", "../..", "../../other", "/etc", "../frontend"])).toEqual([]);
  expect(outputFolders("/copy", "", ["dist/client", "."])).toEqual(["/copy/dist/client"]);
});

describe("a frontend", () => {
  it.each<[Record<string, string>, object]>([
    [{ next: "16.0.0", react: "19", "react-dom": "19" }, { framework: "next", version: "16.0.0" }],
    [{ astro: "6.0.0", "react-dom": "19" }, { framework: "astro", version: "6.0.0" }],
    [{ "@angular/core": "21.0.0" }, { framework: "angular", version: "21.0.0" }],
    [{ vue: "3.5.0", vite: "8.0.0" }, { framework: "vue", version: "3.5.0" }],
    [{ "react-dom": "19.2.0", vite: "8.0.0" }, { framework: "vite", version: "19.2.0" }],
    [{ nuxt: "4.0.0", vue: "3.5.0" }, { other: "Nuxt" }],
    [{ "react-scripts": "5.0.0", "react-dom": "18" }, { other: "Create React App" }],
    [{ vite: "8.0.0" }, { other: "Vite without React" }],
  ])("is named by its packages: %j", (dependencies, expected) => {
    expect(frameworkOf({ dependencies })).toEqual(expected);
  });

  it("has the pages its framework finds by file", () => {
    expect(pagesOf(files(["app/page.tsx"], ["app/(shop)/orders/[id]/page.tsx"], ["app/api/ping/route.ts"], ["app/layout.tsx"], ["src/pages/_app.tsx"], ["src/pages/about.tsx"]), "next")).toEqual(["/", "/about", "/api/ping", "/orders/[id]"]);
    expect(pagesOf(files(["src/pages/index.astro"], ["src/pages/blog/[slug].astro"], ["src/layouts/Base.astro"]), "astro")).toEqual(["/", "/blog/[slug]"]);
  });

  it("has the pages of its router, and of its HTML files", () => {
    const vue = 'import { createRouter } from "vue-router";\nexport default createRouter({ routes: [{ path: "/", component: Home }, { path: "/orders/:id", component: Order }] });\n';
    expect(pagesOf(files(["index.html"], ["src/router.ts", vue]), "vue")).toEqual(["/", "/orders/:id"]);
    const angular = 'import { Routes } from "@angular/router";\nexport const routes: Routes = [{ path: "", component: Home }, { path: "orders", component: Orders }];\n';
    expect(pagesOf(files(["src/app/app.routes.ts", angular]), "angular")).toEqual(["/", "/orders"]);
    // A path that is no page: another object, in a file without a router.
    expect(pagesOf(files(["index.html"], ["legal.html"], ["src/icons.ts", 'export const icon = { path: "/M0 0" };\n']), "vite")).toEqual(["/", "/legal.html"]);
  });

  it("makes the requests written in its code", () => {
    const code: Array<[string, string]> = [["src/api.ts", `
      fetch("/api/orders?open=1");
      fetch(\`\${base}/api/orders/\${id}\`, { method: "DELETE" });
      axios.post("/api/login", { email });
      apiClient.get<Order[]>(\`/api/users/\${user.id}/orders\`);
      fetch("https://maps.example.com/tiles");
      // fetch("/api/gone");
      router.push("/orders");
      const text = "/api/not-a-request";
    `]];
    expect(requestsOf(code)).toEqual(["DELETE /api/orders/:value", "GET /api/orders", "GET /api/users/:value/orders", "GET https://maps.example.com/tiles", "POST /api/login"]);
  });

  it("is read in a moment when it holds a script of megabytes, or data written into its code", () => {
    const start = Date.now();
    expect(requestsOf([["public/vendor.js", `${"a.client.x.".repeat(100_000)};fetch("/api/orders")`], ["src/font.ts", `export const font = "${"requestx".repeat(200_000)}";`]])).toEqual(["GET /api/orders"]);
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  it("says where it is built and which variables its build reads", () => {
    const read = (entries: Array<[string, string?]>, framework: Parameters<typeof readFrontend>[1], scripts: Record<string, string>, shared = false) =>
      readFrontend({ files: files(...entries), names: entries.map(([file]) => file), manifest: { scripts }, packageManager: "pnpm", folder: "web", shared }, framework, "1");
    expect(read([["vite.config.ts", 'export default ({ mode }) => ({ build: { outDir: "../server/public" }, x: loadEnv(mode, ".", "").API_ORIGIN, y: env.SITE_NAME });'], ["src/a.ts", "import.meta.env.VITE_KEY; import.meta.env.DEV; process.env.NODE_ENV;"], [".env.example", "VITE_NAME=x\n"]], "vite", { build: "vite build" }))
      .toMatchObject({ build: "pnpm run build", output: "../server/public", environment: ["SITE_NAME", "VITE_KEY", "VITE_NAME"], language: "typescript" });
    expect(read([["next.config.mjs", 'export default { output: "export" };'], ["pages/index.jsx"]], "next", { build: "next build" })).toMatchObject({ output: "out", language: "javascript" });
    expect(read([["next.config.mjs", "export default {};"]], "next", {})).toMatchObject({ output: ".next", build: null });
    expect(read([["vite.config.ts", 'export default { root: "client", build: { outDir: path.resolve(import.meta.dirname, "dist/public") } };']], "vite", { build: "tsc && vite build --mode live && esbuild server/index.ts" }, true)).toMatchObject({ build: "vite build --mode live", output: "dist/public" });
  });
});

describe("one package with both", () => {
  it("is parted by what the pages import", () => {
    const all = files(
      ["index.html", '<script type="module" src="/src/main.tsx"></script>'],
      ["src/main.tsx", 'import "@/lib/api";\nimport "../shared/types";\n'], ["src/lib/api.ts", 'export * from "./more";\n'], ["src/lib/more.ts"], ["src/logo.svg"],
      ["tsconfig.json", '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }'],
      ["server/index.ts", 'import "../shared/types.js";\nimport "./mail";\n'], ["server/mail.tsx"], ["server/unused.ts"], ["shared/types.ts"],
    );
    const { frontend, shared, root } = screens({ files: all, tree: new Map([...all].map(([file]) => [file, { contents: Buffer.alloc(0), executable: false }])) });
    expect([...frontend].sort()).toEqual(["index.html", "src/lib/api.ts", "src/lib/more.ts", "src/logo.svg", "src/main.tsx"]);
    expect({ shared, root }).toEqual({ shared: ["shared/types.ts"], root: "" });
  });
});

describe("the same file from another place", () => {
  it("may import by another path, and nothing else", () => {
    const same = (file: string, left: string, right: string) => withoutPaths(file, left) === withoutPaths(file, right);
    expect(same("a.ts", 'import { A } from "../../server/types";\n', 'import { A } from "../shared/types.js";\n')).toBe(true);
    expect(same("a.ts", 'import { A } from "./a";\n', 'import { B } from "./a";\n')).toBe(false);
    expect(same("a.ts", 'import x from "react";\n', 'import x from "preact";\n')).toBe(false);
    expect(same("a.ts", 'fetch("./a/orders");\n', 'fetch("./b/orders");\n')).toBe(false);
    expect(same("index.html", '<script type="module" src="/client/src/main.tsx">', '<script type="module" src="/src/main.tsx">')).toBe(true);
    expect(same("index.html", '<a href="/a/help">', '<a href="/b/help">')).toBe(false);
    expect(same("vite.config.ts", 'outDir: "../server/public"', 'outDir: "../backend/public"')).toBe(true);
  });
});

describe("the record of a build", () => {
  it("compares what was the same twice, and says what changed", async () => {
    const folder = await scratch();
    await write(folder, { "dist/index.html": "a", "dist/assets/x-12345678.js": "b", "dist/x.js.map": "c", "dist/cache/1": "d" });
    const built = (await builtFiles(path.join(folder, "dist")))!;
    expect([...built.keys()].sort()).toEqual(["assets/x-12345678.js", "index.html"]);
    expect(await builtFiles(path.join(folder, "none"))).toBeUndefined();

    const exact = recordBuild(built, built);
    expect(exact).toMatchObject({ exact: true });
    expect(buildFindings(exact, built)).toEqual([]);
    const other = new Map([["index.html", "changed"], ["assets/x-87654321.js", "b"]]);
    expect(buildFindings(exact, other)[0]).toMatchObject({ rule: "adopt/frontend-build", message: "The frontend's build does not write what the old code's did.\n- changed: index.html\n- gone: assets/x-12345678.js\n- new: assets/x-87654321.js" });
    // A file that differs by itself is not compared, nor is a new one then.
    const loose = recordBuild(built, new Map([...built, ["index.html", "again"]]));
    expect(loose).toMatchObject({ exact: false });
    expect(Object.keys(loose.files)).toEqual(["assets/x-12345678.js"]);
    expect(buildFindings(loose, new Map([...built, ["index.html", "once more"], ["new.txt", "x"]]))).toEqual([]);
  });
});

describe("a project whose folders are installed apart", () => {
  const project = async (changes: Record<string, string>) => {
    const root = await scratch();
    await write(root, {
      "praxis.config.json": JSON.stringify({ schemaVersion: 4, name: "shop", shape: "fullstack", backend: { architecture: "server", stack: "express" }, frontend: { framework: "vite" }, packageManager: "npm" }),
      "backend/package.json": '{"scripts":{"lint":"eslint ."}}', "frontend/package.json": "{}", "backend/test/contract/a.test.ts": "", ...changes,
    });
    return root;
  };
  const locks = { "backend/package-lock.json": "{}", "frontend/package-lock.json": "{}" };

  it("is installed, and checked by verify, in both", async () => {
    const root = await project(locks);
    expect(installFolders(root)).toEqual(["backend", "frontend"]);
    const context = { project: loadVerifyProject(root) } as VerifyContext;
    expect(dependenciesStep.applies!(context)).toBe(true);
    await write(root, { "backend/node_modules/.keep": "" });
    expect((await dependenciesStep.run(context)).findings).toMatchObject([{ file: "frontend/package.json", fix: "Install them from the lockfile: cd frontend && npm ci" }]);
    expect(resolveCommand(context.project, "contract")?.spec.display).toBe("cd backend && npx vitest run test/contract");
    await write(root, { "frontend/node_modules/.keep": "" });
    expect(await dependenciesStep.run(context)).toEqual({ ok: true, findings: [] });
  });

  it("is not a workspace, which is installed at its root as before", async () => {
    expect(installFolders(await project({ "package.json": '{"workspaces":["frontend","backend"]}', "package-lock.json": "{}", ...locks }))).toEqual([""]);
    expect(installFolders(await project({ "package.json": "{}", "package-lock.json": "{}" }))).toEqual([""]);
    expect(installFolders(await scratch())).toEqual([""]);
    // A Python or Go backend: only its frontend is a Node package.
    const other = await scratch();
    await write(other, { "backend/pyproject.toml": "", "backend/pdm.lock": "", "frontend/package.json": "{}", "frontend/package-lock.json": "{}" });
    expect(installFolders(other)).toEqual([""]);
  });
});
