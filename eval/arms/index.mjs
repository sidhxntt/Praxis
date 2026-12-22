// The arms, by id. The runner resolves an arm here and calls its setup().

import * as a from "./a-bare.mjs";
import * as b from "./b-starter.mjs";
import * as c from "./c-praxis.mjs";
import * as d from "./d-praxis-no-context.mjs";

export const ARMS = { a, b, c, d };
export const ARM_IDS = Object.keys(ARMS);

export function arm(id) {
  const found = ARMS[id?.toLowerCase()];
  if (!found) throw new Error(`unknown arm ${id}: use one of ${ARM_IDS.join(", ")}`);
  return found;
}

/** The shape an arm starts from, which decides which overlays exist for it. */
export function shapeOf(id, { praxisVersion = "2.0" } = {}) {
  const found = arm(id);
  if (found.shape) return found.shape;
  return c.VERSIONS[praxisVersion]?.shape ?? "praxis";
}
