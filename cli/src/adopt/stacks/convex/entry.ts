import type { StackEntry } from "../../stack";
import type { ConvexDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A Convex backend in TypeScript, with whatever frontend is beside it left as it is. */
export const convex: StackEntry<ConvexDetected> = {
  id: "convex",
  name: "Convex",
  priority: 50,
  needs: "functions in TypeScript in convex/, a schema, Convex 1.39 or later and committed generated code; a frontend beside it stays as it is",
  summary: "Convex",
  adopts: ({ shape, backend }) => shape === "backend" && backend?.architecture === "serverless" && backend.platform === "convex",
  detected: ({ object, text, nullable, strings }) => ({
    description: "What was read from the repository; null when its stack is refused.",
    ...object({
      stack: { const: "convex" },
      name: text,
      folder: { ...nullable, description: "The project's folder in its repository; null at the repository's root." },
      packageManager: text,
      versions: object({ convex: text, convexTest: nullable, typescript: nullable }),
      app: object({ build: nullable, test: nullable }),
      functions: {
        type: "array",
        description: "The functions found by reading the code. praxiflow adopt --next asks a local backend for the whole list.",
        items: object({
          path: { type: "string", description: "The path clients call: messages:list" },
          kind: { enum: ["query", "mutation", "action"] },
          visibility: { enum: ["public", "internal"] },
          builder: { type: "string", description: "What it is made with: query, or a builder of the project such as authedQuery" },
          source: { type: "string", description: "file:line" },
        }),
      },
      routes: { type: "array", description: "The HTTP routes found by reading the code.", items: object({ method: text, path: text, source: { type: "string", description: "file:line" } }) },
      crons: { ...strings, description: "Names of the scheduled jobs." },
      tables: strings,
      environment: { ...strings, description: "Names of the environment variables the code and .env.example mention, never their values." },
      authConfig: { ...nullable, description: "The file that names the login providers; null without one." },
      vitestConfig: nullable,
      deployment: { ...strings, description: "CI and hosting files that are there already. For a project in a folder, files outside it that name the folder too, each starting with ../" },
    }),
  }),
  describe: ({ versions, packageManager, functions, routes, crons, tables }) => {
    const open = functions.filter((item) => item.visibility === "public").length;
    return [
      `Convex ${versions.convex}, TypeScript ${versions.typescript ?? "not listed"}, ${packageManager}`,
      `${plural(open, "public function")} and ${functions.length - open} internal found by reading the code, ${plural(routes.length, "HTTP route")}, ${plural(crons.length, "scheduled job")}, ${plural(tables.length, "table")}.`,
    ];
  },
  manifest: () => "package.json",
  load: async () => (await import("./index")).CONVEX,
};
