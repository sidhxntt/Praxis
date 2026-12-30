import { z } from "zod";
import type { MigrationToolInfo } from "../../../foundation/types";
import { newState, serverState } from "../../server";
import type { GinDetected } from "./detect";
import { lastVersion } from "./foundation";

/* What praxis.adoption.json has for a Gin backend, beside what every server has. */

const text = z.string().min(1);
const values = z.record(z.string(), z.string());

const fields = serverState.extend({
  /** The module path in go.mod. It never changes: others may import it, and the image is built with it. */
  module: text,
  migrationTool: z.strictObject({ name: z.enum(["golang-migrate", "goose"]), table: z.string().regex(/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/).optional(), atStart: z.boolean().optional() }),
  /** The version of the tool, for its command line; null for the one Praxis knows. */
  migrationToolVersion: text.nullable(),
  /** Where the migrations were when the adoption started, and the last of them. */
  migrationFolder: text,
  lastMigration: text,
  /** The application applies its migrations as it starts. */
  migratesAtStart: z.boolean(),
  /** The variable the application reads its database address from: the hosting sets that one. */
  databaseVariable: z.string().regex(/^[A-Za-z_]\w*$/),
  /** What the old code told its HTTP server, Gin and its database pool. */
  settings: z.strictObject({ server: values, engine: values, trustedProxies: z.string().nullable(), pool: values }),
});
/** The tool's own field, which the architecture record keeps, says the same as "migratesAtStart", which is the one to correct. */
const withStart = <S extends { migratesAtStart: boolean; migrationTool: MigrationToolInfo }>(state: S): S => {
  const { atStart: _, ...tool } = state.migrationTool;
  return { ...state, migrationTool: { ...tool, ...(state.migratesAtStart ? { atStart: true } : {}) } };
};
export const ginState = fields.transform(withStart);
export type GinState = z.infer<typeof ginState>;

export function newGinState(detected: GinDetected, config: object, startCommit: string, praxisVersion: string): GinState {
  const { module, migrationTool, migrationToolVersion, migrationFolder, migrations, migratesAtStart, databaseVariable, settings } = detected;
  const state = newState(detected, config, startCommit, praxisVersion);
  return withStart({
    ...state,
    $comment: `Correct "app" and "migratesAtStart", complete "routes", list under "testsLeftOut" the tests that cannot run here, and give test values under "environment" (never a real secret: this file is committed). Under "accepted" goes a change to an answer that the person wants, with the reason: { "route": "GET /orders", "what": [...], "reason": "..." }; adopt names what to write there. praxiflow adopt --next writes the rest.`,
    module, migrationTool, migrationToolVersion, migrationFolder: migrationFolder || "db/migrations", lastMigration: lastVersion(migrations), migratesAtStart, databaseVariable, settings,
  });
}
