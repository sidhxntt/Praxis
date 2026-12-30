import { z } from "zod";
import { UsageError } from "../../../cli/terminal";
import { PYTHON_TOOLS } from "../../../foundation/pythonTool";
import { apiPrefixFor, checkEnvironment, newState, serverState } from "../../server";
import { ADOPTION_FILE } from "../../stack";
import type { DjangoDetected } from "./detect";

/* praxis.adoption.json of a Django project: a server's, and what is Django's own. */

const projectFile = z.string().refine((value) => value.endsWith(".py") && !value.startsWith("/") && !value.split("/").includes(".."), { message: "must be a Python file of the project, such as shop/wsgi.py" });

export const djangoState = serverState.extend({
  /** What installs and runs the project. It stays. */
  pythonTool: z.enum(PYTHON_TOOLS),
  /** Commands that run after the migrations on every empty database, for an account no route can make. */
  accounts: z.array(z.string().min(1)),
  /** Files that stay at their old place and import from the new one. */
  legacyModules: z.array(projectFile),
  /** DJANGO_SETTINGS_MODULE when the adoption started: a host may set it. */
  settingsModule: z.string().nullable(),
  /** Changes to the settings that the person wants. Each ends up in the decision record. */
  settingsChanged: z.array(z.strictObject({ name: z.string().min(1), reason: z.string().trim().min(1) })),
});
export type DjangoState = z.infer<typeof djangoState>;

const SUPERUSER: Readonly<Record<string, string>> = { DJANGO_SUPERUSER_USERNAME: "staff", DJANGO_SUPERUSER_EMAIL: "staff@example.com", DJANGO_SUPERUSER_PASSWORD: "only-for-tests-Staff-1" };

/** Pages of the admin, and of files, are not under the API's prefix. */
const isApi = ({ path }: { path: string }) => !/\*\w+\}?$/.test(path) && !/^\/(static|media|admin|robots\.txt|favicon\.ico)\b/.test(path);

export function beginDjango(detected: DjangoDetected, config: object, startCommit: string, praxisVersion: string): DjangoState {
  const { runtime: _none, ...state } = newState(detected, config, startCommit, praxisVersion);
  const superuser = detected.accounts.some((command) => /\bcreatesuperuser\b/.test(command)) ? SUPERUSER : {};
  return {
    ...state,
    $comment: `${state.$comment} "accounts" are commands that run after the migrations on every empty database, for an account no route can make. "legacyModules" stay at their old place in stage 3, because a migration or a host names them.`,
    environment: { ...state.environment, ...superuser, ...(detected.settings ? { DJANGO_SETTINGS_MODULE: detected.settings } : {}) },
    apiPrefix: apiPrefixFor(detected.routes.filter(isApi)),
    pythonTool: detected.packageManager,
    accounts: detected.accounts,
    legacyModules: detected.legacyModules,
    settingsModule: detected.settings,
    settingsChanged: [],
  };
}

export function checkDjangoState(state: DjangoState): void {
  checkEnvironment(state);
  const { app, pythonTool } = state;
  if (app.portVariable && !new RegExp(`\\$\\{?${app.portVariable}\\b`).test(app.start) && /(--bind|--port|-b)[= ]\S*\d{2,5}\b/.test(app.start)) {
    throw new UsageError(`${ADOPTION_FILE}: app.start names a port of its own, and app.portVariable says the port is in ${app.portVariable}. Write $${app.portVariable} in the command, or set portVariable to null and port to the number.`);
  }
  if (!new RegExp(`\\b${pythonTool} run\\b`).test(app.start)) throw new UsageError(`${ADOPTION_FILE}: app.start must run in the project's own environment: begin it with "${pythonTool} run".`);
}
