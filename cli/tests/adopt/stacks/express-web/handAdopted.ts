import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { moveCode } from "../../handAdopted";

/*
 * The agent's work in stage 3 on the two fixtures, done by hand: the folders
 * renamed or the package split, the backend's code moved as for the flat
 * Express API (../../handAdopted.ts), and nothing of the frontend changed.
 */

function files(root: string) {
  const at = (file: string) => path.join(root, file);
  const read = (file: string) => readFileSync(at(file), "utf8");
  const write = (file: string, text: string) => { mkdirSync(path.dirname(at(file)), { recursive: true }); writeFileSync(at(file), text); };
  const change = (file: string, ...pairs: Array<[string, string]>) => write(file, pairs.reduce((text, [from, to]) => {
    if (!text.includes(from)) throw new Error(`${file} does not have: ${from}`);
    return text.split(from).join(to);
  }, read(file)));
  const move = (from: string, to: string) => { if (existsSync(at(from))) { mkdirSync(path.dirname(at(to)), { recursive: true }); cpSync(at(from), at(to), { recursive: true }); rmSync(at(from), { recursive: true }); } };
  return { at, read, write, change, move, remove: (file: string) => rmSync(at(file), { recursive: true, force: true }) };
}

/** The backend, with the reference's folder of it: moveCode expects a Compose file there too, which this project has at its root. */
function moveBackend(root: string, reference: string): void {
  const copy = mkdtempSync(path.join(os.tmpdir(), "praxis-adopt-hand-"));
  try {
    cpSync(path.join(reference, "backend"), copy, { recursive: true });
    for (const file of ["docker-compose.yml", ".dockerignore"]) if (!existsSync(path.join(copy, file))) cpSync(path.join(reference, file), path.join(copy, file));
    moveCode(path.join(root, "backend"), copy);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  const { read, write, remove } = files(root);
  remove("backend/docker-compose.yml");
  write("docker-compose.yml", `name: server\n${readFileSync(path.join(reference, "docker-compose.yml"), "utf8")}`.replace(/CORS_ORIGIN: .*\n/, "CORS_ORIGIN: \"\"\n").replace(/ {6}# The browser calls[^]*?(?= {6}CORS_ORIGIN)/, ""));
  write(".gitignore", `${read(".gitignore").split("\n").filter((line) => !/src\/db\/client/.test(line)).join("\n").trimEnd()}\ncoverage\n`);
}

/** server/ and web/, each with its own lockfile or in a workspace. */
export function adoptShop(root: string, reference: string): void {
  const { change, move, at } = files(root);
  move("server", "backend");
  move("web", "frontend");
  change("Makefile", ["cd server", "cd backend"], ["cd web", "cd frontend"]);
  change("netlify.toml", ['base = "web"', 'base = "frontend"']);
  change(".github/workflows/checks.yml", ["working-directory: web", "working-directory: frontend"]);
  change("frontend/README.md", ["`web/`", "`frontend/`"]);
  if (existsSync(at("package.json"))) {
    change("package.json", ['"server"', '"backend"'], ['"web"', '"frontend"']);
    cpSync(path.join(reference, ".dockerignore"), at(".dockerignore"));
  }
  moveBackend(root, reference);
}

/** Express and the site in one package, where Express serves the site. */
export function splitPackage(root: string, reference: string): void {
  const { read, write, move, remove, change } = files(root);
  const was = JSON.parse(read("package.json")) as Record<string, any>;
  const screen = /^(react|react-dom|react-router|vite|@vitejs\/|@types\/react)/;
  const part = (field: string, keep: (name: string) => boolean) => Object.fromEntries(Object.entries(was[field] as Record<string, string>).filter(([name]) => keep(name)));
  const manifest = (file: string, value: object) => write(file, `${JSON.stringify(value, null, 2)}\n`);

  for (const file of ["src", "prisma", "prisma.config.ts", "tsconfig.json", "jest.config.js", "Dockerfile", ".env.example", "docker-compose.yml"]) move(file, `backend/${file}`);
  move("client", "frontend");
  move("vite.config.ts", "frontend/vite.config.ts");
  change("frontend/vite.config.ts", ['  root: "client",\n', ""], ['outDir: "../dist/client"', 'outDir: "dist"']);
  manifest("backend/package.json", { name: "shop-api", version: was.version, private: true, type: "module", scripts: { ...was.scripts, build: "prisma generate && tsc" }, dependencies: part("dependencies", (name) => !screen.test(name)), devDependencies: part("devDependencies", (name) => !screen.test(name)) });
  manifest("frontend/package.json", { name: "shop-web", version: was.version, private: true, type: "module", scripts: { dev: "vite", build: "vite build" }, dependencies: part("dependencies", (name) => screen.test(name)), devDependencies: { ...part("devDependencies", (name) => screen.test(name)), typescript: was.devDependencies.typescript } });
  // Prisma's client was written to src/db/client, which moves with the rest; Praxis's generator names its folder from the root.
  change("backend/prisma/schema.prisma", ['"../backend/src/generated/prisma"', '"../src/generated/prisma"']);
  // What Praxis wrote in stage 2 is in backend/ already.
  moveBackend(root, reference);
  manifest("package.json", {
    name: was.name, version: was.version, private: true, type: "module", workspaces: ["backend", "frontend"],
    scripts: { build: "npm run build --workspace frontend && npm run build --workspace backend", start: "npm run start --workspace backend", test: "npm run test --workspace backend" },
    overrides: (JSON.parse(readFileSync(path.join(reference, "package.json"), "utf8")) as Record<string, unknown>).overrides,
  });
  const backend = JSON.parse(read("backend/package.json")) as Record<string, unknown>;
  delete backend.overrides;
  manifest("backend/package.json", backend);
  remove("backend/.dockerignore");
  write(".dockerignore", readFileSync(path.join(reference, ".dockerignore"), "utf8"));

  // The site is served as before, from where the frontend's build is now.
  write("backend/src/http/site.ts", `import path from "node:path";
import express, { Router, type RequestHandler } from "express";

const site = path.resolve("../frontend/dist");

/** The site, as before: its files, and its pages, which all are index.html. */
export function createSiteRouter(): Router {
  const router = Router();
  const page: RequestHandler = (_request, response) => {
    response.sendFile(path.join(site, "index.html"));
  };
  router.use(express.static(site, { index: false }));
  router.get("/", page);
  router.get("/login", page);
  return router;
}
`);
  change("backend/src/app.ts",
    ['import { createPlainHealthRouter } from "./http/plain-health.js";\n', 'import { createPlainHealthRouter } from "./http/plain-health.js";\nimport { createSiteRouter } from "./http/site.js";\n'],
    ["  app.use(apiErrorHandler(", "  app.use(createSiteRouter());\n  app.use(apiErrorHandler("]);
  // Two more addresses outside the prefix, like /health.
  const page = (route: string, name: string) => `  ${route}:
    get:
      operationId: ${name}
      summary: A page of the site
      tags: [site]
      responses:
        "200":
          description: The page.
          content:
            text/html:
              schema:
                type: string
`;
  change("backend/openapi/openapi.yaml", ["  # @praxis:openapi-paths\n", `${page("/", "getHomePage")}${page("/login", "getLoginPage")}  # @praxis:openapi-paths\n`]);
  change("backend/test/contract/openapi.test.ts", ['path !== "/health"', '!["/health", "/", "/login"].includes(path)']);
  change("backend/Dockerfile",
    ["COPY backend ./backend\nWORKDIR /app/backend\nRUN npm run build\n", "COPY backend ./backend\nCOPY frontend ./frontend\nRUN npm run build --workspace frontend\nWORKDIR /app/backend\nRUN npm run build\n"],
    ["npm ci --workspace backend\n", "npm ci\n"],
    ["COPY --from=build /app/backend/dist /app/backend/dist\n", "COPY --from=build /app/backend/dist /app/backend/dist\nCOPY --from=build /app/frontend/dist /app/frontend/dist\n"]);
}
