import type { StackEntry } from "../../stack";
import type { ExpressDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** An Express backend on its own: TypeScript, Prisma and PostgreSQL. */
export const express: StackEntry<ExpressDetected> = {
  id: "express",
  name: "Express",
  priority: 20,
  needs: "TypeScript with ES modules, Express 5, Prisma 7 on PostgreSQL with a migration history",
  summary: "Express with Prisma on PostgreSQL",
  adopts: ({ shape, backend }) => shape === "backend" && backend?.architecture === "server" && backend.stack === "express",
  detected: (kit) => kit.server(["express", "prisma", "typescript"]),
  describe: ({ versions, app, packageManager, routes, migrations }) => [
    `Express ${versions.express}, Prisma ${versions.prisma || "not used"}, TypeScript ${versions.typescript || "not used"}, ${packageManager}`,
    `Starts from ${app.entry ?? "an entry file that was not found"}. ${plural(routes.length, "route")} found by reading the code, ${plural(migrations.length, "migration")}.`,
  ],
  manifest: () => "package.json",
  load: async () => (await import("./index")).EXPRESS,
};
