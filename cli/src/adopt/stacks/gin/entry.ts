import type { StackEntry } from "../../stack";
import type { GinDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A Gin backend on its own: pgx on PostgreSQL, with goose or golang-migrate. */
export const gin: StackEntry<GinDetected> = {
  id: "gin",
  name: "Gin",
  priority: 40,
  needs: "Go 1.25 or newer, Gin, and pgx 5 on PostgreSQL with migrations of goose or golang-migrate",
  summary: "Gin with pgx on PostgreSQL",
  adopts: ({ shape, backend }) => shape === "backend" && backend?.architecture === "server" && backend.stack === "gin",
  detected: (kit) => {
    const values = { type: "object", additionalProperties: { type: "string" } };
    return kit.server(["go", "gin", "pgx"], {
      stack: { const: "gin" },
      module: kit.text,
      migrationTool: kit.object({ name: { enum: ["golang-migrate", "goose"] }, table: kit.text }, ["table"]),
      migrationToolVersion: kit.nullable,
      databaseVariable: kit.text,
      migrationFolder: kit.text,
      migratesAtStart: { type: "boolean" },
      settings: kit.object({ server: values, engine: values, trustedProxies: kit.nullable, pool: values }),
      commands: kit.strings,
      outside: kit.strings,
      readme: { type: "boolean" },
    });
  },
  describe: ({ versions, app, routes, migrations, migrationTool, migrationFolder, migratesAtStart }) => [
    `Go ${versions.go}, Gin ${versions.gin}, pgx ${versions.pgx || "not used"}`,
    `Starts from ${app.entry ?? "an entry file that was not found"}. ${plural(routes.length, "route")} found by reading the code, ${plural(migrations.length, "migration")}${migrations.length ? ` of ${migrationTool.name} in ${migrationFolder}, applied ${migratesAtStart ? "as it starts" : "apart from the application"}` : ""}.`,
  ],
  manifest: () => "go.mod",
  load: async () => (await import("./index")).GIN,
};
