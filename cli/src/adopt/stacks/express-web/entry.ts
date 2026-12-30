import type { StackEntry } from "../../stack";
import type { ExpressWebDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const place = (name: string) => (name ? `${name}/` : "the root");
const LABELS: Readonly<Record<string, string>> = { next: "Next.js", vite: "React with Vite", vue: "Vue", astro: "Astro", angular: "Angular" };

/** An Express backend and its frontend, as one project. Called Express too, so the lists of stacks name it once. */
export const expressWeb: StackEntry<ExpressWebDetected> = {
  id: "express-web",
  name: "Express",
  // Before Express alone, which refuses the frontend.
  priority: 10,
  needs: "a Next.js, Vite (React), Vue, Astro or Angular frontend may be in a folder beside the backend or in the same package",
  summary: "Express with its frontend",
  adopts: ({ shape, backend }) => shape === "fullstack" && backend?.architecture === "server" && backend.stack === "express",
  detected: (kit) => kit.server(["express", "prisma", "typescript"], {
    stack: { const: "express-web" },
    backend: { type: "string", description: "The backend's folder in the project; empty when it is the root. app is about this folder: its commands run there." },
    install: { enum: ["apart", "workspace", "one-package"], description: "Where dependencies are installed: each folder has its own lockfile, one lockfile at the root for both, or one package.json for both." },
    frontend: kit.object({
      folder: { type: "string", description: "Its folder in the project; empty when it shares the root." },
      framework: { enum: ["next", "vite", "vue", "astro", "angular"] },
      version: kit.text,
      language: { enum: ["typescript", "javascript"] },
      build: { ...kit.nullable, description: "The command that builds the frontend alone; null when it has none." },
      output: { type: "string", description: "Where that writes, from the frontend's folder." },
      environment: { ...kit.strings, description: "Names of the variables its code reads while it is built, never their values." },
      pages: { ...kit.strings, description: "The addresses of its pages found by reading the code." },
      requests: { ...kit.strings, description: "The requests written in its code: GET /api/orders." },
    }),
  }),
  describe: ({ versions, app, packageManager, routes, migrations, backend, frontend }) => [
    `Express ${versions.express}, Prisma ${versions.prisma || "not used"}, TypeScript ${versions.typescript || "not used"} in ${place(backend)}, ${LABELS[frontend.framework]} in ${place(frontend.folder)}, ${packageManager}`,
    `The backend starts from ${app.entry ?? "an entry file that was not found"}. Found by reading the code: ${plural(routes.length, "route")}, ${plural(migrations.length, "migration")}, ${plural(frontend.pages.length, "page")} and ${plural(frontend.requests.length, "request")} of the frontend.`,
  ],
  manifest: ({ backend }) => `${backend ? `${backend}/` : ""}package.json`,
  load: async () => (await import("./index")).EXPRESS_WEB,
};
