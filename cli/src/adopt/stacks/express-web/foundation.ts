import { existsSync } from "node:fs";
import path from "node:path";
import type { PraxisConfig } from "../../../config/schema";
import type { Tree } from "../../../lifecycle/tree";
import { composeServed, isRecordFile } from "../../foundation";
import { below } from "../../repository";
import type { LaterFile } from "../../stack";
import { ExpressPlan, MIGRATION, planExpress } from "../express/foundation";
import type { ExpressWebDetected } from "./detect";
import { BACKEND, HOSTS, inside } from "./project";
import type { ExpressWebState } from "./state";

/*
 * What stage 2 adds: the same files as for Express alone, beside the backend
 * where it is now. Nothing is added to the frontend, in any stage.
 */

const COMPOSE = "docker-compose.yml";

/**
 * What an adopted project does without. The frontend is the project's own, so
 * is what only a generated one has: the design kit, the typed client and the
 * check that uses it. CI, package.json and .npmrc at the root are too: a
 * project whose folders are installed apart has none of the root's. Praxis's
 * README is about the frontend it writes. Settings of hosts at the root are the
 * project's own, whatever Praxis module writes a file of that name.
 */
const WITHOUT = ["frontend/", "e2e/", ".claude/", "docs/agents/", ".github/", "/.npmrc", "/README.md"];
export function proposedExclude(detected: Pick<ExpressWebDetected, "install" | "folder" | "deployment">, foundation: Tree): string[] {
  return [
    ...[...foundation.keys()].filter((file) => file.startsWith(`${BACKEND}/`) && MIGRATION.test(file.slice(BACKEND.length + 1))).map((file) => `${path.posix.dirname(file)}/`),
    ...WITHOUT,
    "/package.json",
    "/pnpm-workspace.yaml",
    // The root is not what an image is built from when each folder is installed by itself.
    ...(detected.install === "apart" ? ["/.dockerignore"] : []),
    ...detected.deployment.filter((file) => HOSTS.test(file)).map((file) => `/${file}`),
    ...(detected.folder ? [".gitleaks.toml"] : []),
  ];
}

export async function planFoundation(root: string, config: PraxisConfig, detected: ExpressWebDetected, state: ExpressWebState, templatesRoot?: string): Promise<ExpressPlan> {
  const tree = await composeServed(config, state, undefined, templatesRoot);
  const { backend } = detected;
  const together = detected.install === "one-package";
  const own = new Map([...below(tree, `${BACKEND}/`), [COMPOSE, tree.get(COMPOSE)!]]);
  // One package: the new files go to backend/, where nothing of the project is; its schema and packages are at the root.
  const plan = planExpress(path.join(root, backend), own, detected, together ? path.join(root, BACKEND) : undefined);
  const at = (file: string) => (together && !file.startsWith("prisma/") ? `${BACKEND}/${file}` : `${inside(backend)}${file}`);
  const later: LaterFile[] = [
    ...plan.later.filter((item) => item.path !== COMPOSE).map((item) => ({ ...item, path: at(item.path) })),
    ...rootFiles(root, tree, proposedExclude(detected, tree)),
  ];
  return {
    ...plan,
    tree,
    files: new Map([...plan.files].map(([file, contents]) => [at(file), contents])),
    edits: new Map([...plan.edits].map(([file, contents]) => [`${inside(backend)}${file}`, contents])),
    later: later.sort((left, right) => left.stage - right.stage || (left.path < right.path ? -1 : 1)),
    schema: together ? plan.schema.replace('"../src/generated/prisma"', `"../${BACKEND}/src/generated/prisma"`) : plan.schema,
  };
}

/** The template's files outside the two folders that a later stage adds or merges. */
function rootFiles(root: string, tree: Tree, without: readonly string[]): LaterFile[] {
  const left = (file: string) => without.some((pattern) => (pattern.endsWith("/") ? file.startsWith(pattern) : pattern.replace(/^\//, "") === file));
  return [...tree.keys()].filter((file) => !file.startsWith(`${BACKEND}/`) && !left(file)).flatMap((file) => {
    const taken = existsSync(path.join(root, file));
    if (file === "README.md" && taken) return [];
    const stage = isRecordFile(file) ? 4 : 3;
    return [{ path: file, stage, reason: taken ? "the project has its own; the two are merged then" : stage === 4 ? "it describes a finished adoption" : "it changes how the project is built, tested, started or deployed" }];
  });
}
