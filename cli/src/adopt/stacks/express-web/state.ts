import path from "node:path";
import { z } from "zod";
import { UsageError } from "../../../cli/terminal";
import { checkEnvironment, newState, serverState } from "../../server";
import { ADOPTION_FILE } from "../../stack";
import type { ExpressWebDetected } from "./detect";
import { frontendFacts } from "./frontend";

/*
 * praxis.adoption.json for Express with a frontend: Express's own fields, how
 * the two were laid out when the adoption started, and the frontend.
 */

/** A change to the frontend that the person wants. It ends up in the decision record. */
const acceptedChange = z.strictObject({
  /** Files from the frontend's folder ("src/App.tsx"), pages ("/orders") or "build". */
  what: z.array(z.string().min(1)).min(1),
  reason: z.string().trim().min(1),
});

export const expressWebState = serverState.extend({
  layout: z.strictObject({ backend: z.string(), install: z.enum(["apart", "workspace", "one-package"]) }),
  frontend: z.strictObject({
    ...frontendFacts,
    /** Test values for the variables its build reads. */
    environment: z.record(z.string().regex(/^[A-Za-z_]\w*$/), z.string()),
    accepted: z.array(acceptedChange),
    /** How many files the build wrote on the old code, and how many of them were the same twice, so that later builds are compared by them. */
    built: z.strictObject({ files: z.number(), compared: z.number() }).optional(),
  }),
});
export type ExpressWebState = z.infer<typeof expressWebState>;

const COMMENT = `Correct "app" and "frontend", complete "routes", list under "testsLeftOut" the tests that cannot run here, and give test values under both "environment"s (never a real secret: this file is committed). app is about the backend's folder. praxiflow adopt --next writes the rest.`;

/** A path that a request can only reach when no other matches: the pages an API serves, "/*path". */
const isRest = (route: string) => /^\/?\{?\/?\*/.test(route.replace(/^\/\{/, "{"));

export function beginState(detected: ExpressWebDetected, config: object, startCommit: string, praxisVersion: string): ExpressWebState {
  const { backend, install, frontend } = detected;
  const { environment, version: _version, language: _language, ...facts } = frontend;
  // The routes that serve pages say nothing about the API's prefix.
  const { apiPrefix } = newState({ ...detected, routes: detected.routes.filter((route) => !isRest(route.path) && !(route.method === "GET" && frontend.pages.includes(route.path))) }, config, startCommit, praxisVersion);
  return {
    ...newState(detected, config, startCommit, praxisVersion),
    $comment: COMMENT,
    apiPrefix,
    layout: { backend, install },
    frontend: { ...facts, environment: Object.fromEntries(environment.map((name) => [name, ""])), accepted: [] },
  };
}

export function checkState(state: ExpressWebState): void {
  checkEnvironment(state);
  const address = Object.entries(state.frontend.environment).find(([, value]) => /\bpostgres(ql)?:\/\//.test(value));
  if (address) throw new UsageError(`${ADOPTION_FILE}: "frontend.environment" must not hold a database address (${address[0]}).`);
  for (const [name, folder] of [["layout.backend", state.layout.backend], ["frontend.folder", state.frontend.folder]]) {
    if (folder.startsWith("/") || folder.split("/").includes("..")) throw new UsageError(`${ADOPTION_FILE}: "${name}" must be a folder of the project.`);
  }
  const output = path.posix.join(state.frontend.folder, state.frontend.output);
  if (state.frontend.output.startsWith("/") || output === "." || output.split("/")[0] === "..") throw new UsageError(`${ADOPTION_FILE}: "frontend.output" must be a folder of the project that the build writes, from the frontend's folder.`);
}
