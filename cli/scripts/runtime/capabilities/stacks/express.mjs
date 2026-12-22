// Express's side of the capability specs. Express follows the shared
// conventions (spec 5.5), so its specs are HTTP probes; program probes are npm
// scripts the Express capability slices add when HTTP cannot reach a behaviour
// (`npm run --silent praxis:probe -- <name>` printing `PRAXIS_PROBE <json>`).

import { capture, run } from "../../lib.mjs";
import { probeOutput } from "../protocol.mjs";

export function expressAdapter({ project, env }) {
  return {
    stack: "express",
    programs: [],
    commands: ["seed"],
    async prepare() {},
    async program(name, extra) {
      const output = await run("npm", ["run", "--silent", "praxis:probe", "--", name], { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      const result = await capture("npm", ["run", name], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
