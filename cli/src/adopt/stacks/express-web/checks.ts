import { existsSync } from "node:fs";
import path from "node:path";
import type { Tree } from "../../../lifecycle/tree";
import { COMPOSE_FILES } from "../../../verify/compose";
import type { Finding } from "../../../verify/types";
import type { LogicReport } from "../../logic";
import { changedCommands, workspaceThatLists } from "../../node";
import { below, git, readText } from "../../repository";
import { startFindings } from "../../server";
import { ChangedCommand, finding } from "../../stack";
import { coveredFindings } from "../../steps";
import { anchorFindings, generateAll, inspectExpress, movedLogic, PRAXIS_MIGRATION } from "../express/checks";
import type { ExpressPlan } from "../express/foundation";
import { BACKEND, FRONTEND, inside } from "./project";
import { frontendBefore, frontendFindings, undecidedFrontend } from "./same";
import type { ExpressWebState } from "./state";

/*
 * What is read before anything runs, and the comparisons: Express's own, for a
 * backend that gets another folder on the way, and the frontend's.
 */

/** Where the two are: where they were, until stage 3 has moved them. */
export function placesOf(root: string, { stage, layout, frontend }: Pick<ExpressWebState, "stage" | "layout" | "frontend">): { backend: string; frontend: string } {
  const moved = (folder: string) => (stage === "move" || stage === "handover") && existsSync(path.join(root, folder, "package.json"));
  return { backend: moved(BACKEND) ? BACKEND : layout.backend, frontend: moved(FRONTEND) ? FRONTEND : frontend.folder };
}

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^backend\/(?:src\/|openapi\/|prisma\/schema\.prisma$|test\/support\/|test\/integration\/support\.ts$|\.dependency-cruiser\.cjs$|package\.json$)|^docker-compose\.yml$/;
export async function inspect(root: string, state: ExpressWebState, plan: ExpressPlan): Promise<Finding[]> {
  if (state.stage === "behaviour") return [];
  const { backend, frontend } = placesOf(root, state);
  if (state.stage === "foundation") {
    const [at, written] = [inside(backend), state.layout.install === "one-package" ? `${BACKEND}/` : inside(backend)];
    const express = await inspectExpress(path.join(root, backend), { ...state, foundation: [...below(new Map((state.foundation ?? []).map((file) => [file, true])), written).keys()] }, plan, state.layout.install === "one-package" ? `../${BACKEND}/src/generated/prisma` : undefined);
    return [...express.map((item) => (item.file ? { ...item, file: `${at}${item.file}` } : item)), ...schemaFindings(root, state), ...frontendFindings(root, state, frontend)];
  }
  const findings = layoutFindings(root, state);
  // The rest of the checks look in these folders.
  if (findings.length) return findings;
  const { entry } = state.app;
  // In one package the old one was outside backend/, so its place says it all.
  const old = entry ? [...(state.layout.install === "one-package" ? [entry] : []), ...(plan.tree.has(`${BACKEND}/${entry}`) ? [] : [`${BACKEND}/${entry}`])] : [];
  const left = old.find((file) => existsSync(path.join(root, file)));
  if (left) findings.push(finding("entry-left", "The old entry file is still there. Two entry points drift apart.", `Move what it does to ${BACKEND}/src/server.ts and ${BACKEND}/src/app.ts, delete it, and point the start script at the new one.`, left));
  return [
    ...findings,
    ...coveredFindings(state.exclude, plan.tree.keys(), NEEDED),
    ...startFindings(state),
    ...schemaFindings(root, state),
    ...frontendFindings(root, state, FRONTEND),
    ...(state.stage === "handover" ? undecidedFrontend(root, state) : []),
  ];
}

/** Stages 3 and 4: the two folders are where Praxis's commands look, and installed as before. */
function layoutFindings(root: string, { layout, frontend }: ExpressWebState): Finding[] {
  const findings: Finding[] = [];
  const has = (file: string) => existsSync(path.join(root, file));
  const split = layout.install === "one-package";
  for (const [was, is, what] of [[layout.backend, BACKEND, "backend"], [frontend.folder, FRONTEND, "frontend"]]) {
    if (!has(`${is}/package.json`)) {
      findings.push(finding("layout", `The ${what} is not in ${is}/, where Praxis's commands look for it: there is no ${is}/package.json.`, split ? `Move its files there with git mv, and give it a package.json with the packages it uses, in the versions it has.` : `git mv ${was} ${is}, and correct what names the old folder.`));
    } else if (was && was !== is && has(`${was}/package.json`)) {
      findings.push(finding("layout", `The ${what} is in ${is}/ and in ${was}/.`, `Keep the one in ${is}/.`, `${was}/package.json`));
    }
  }
  const compose = has(BACKEND) ? git(root, "ls-files", "-z", "--", BACKEND).output.split("\0").map((file) => file.slice(BACKEND.length + 1)).find((file) => COMPOSE_FILES.includes(file)) : undefined;
  if (compose) findings.push(finding("compose-place", "Praxis's commands read and extend docker-compose.yml at the project's root. This one would be read instead of it.", `Move it: git mv ${BACKEND}/${compose} docker-compose.yml. Correct the paths in it, which start from the root then.`, `${BACKEND}/${compose}`));
  if (layout.install !== "apart" && findings.length === 0) {
    const missing = [BACKEND, FRONTEND].filter((folder) => workspaceThatLists(root, folder) === undefined);
    if (missing.length) findings.push(finding("layout", `The dependencies are installed at the root, whose workspace does not list ${missing.join(" and ")}.`, `Add "workspaces": ["${BACKEND}", "${FRONTEND}"] to the root's package.json (packages in pnpm-workspace.yaml for pnpm), and install there: the lockfile keeps the versions it has.`, "package.json"));
  }
  return findings;
}

/* ------------------------------------------------------------ old migrations */

const MIGRATIONS = "prisma/migrations/";

/**
 * Every old migration is in the same folder below prisma/migrations, byte for
 * byte, wherever the backend is now, and new ones come after the last.
 */
export function frozenMigrations(root: string, state: ExpressWebState): Finding[] {
  const files = (commit: string, folder: string) => new Map(git(root, "ls-tree", "-r", "-z", commit, `${inside(folder)}${MIGRATIONS}`).output.split("\0").filter(Boolean).map((line) => {
    const [, hash, file] = /^\d+ \w+ (\w+)\t([^]*)$/.exec(line)!;
    return [file.slice(inside(folder).length), hash] as const;
  }));
  const { backend } = placesOf(root, state);
  const old = files(state.startCommit, state.layout.backend);
  // In one package the schema may still be at the root, in stage 3 too.
  const now = files("HEAD", backend);
  const findings = [...old].filter(([file, hash]) => now.get(file) !== hash).map(([file]) => {
    const [was, is] = [`${inside(state.layout.backend)}${file}`, `${inside(backend)}${file}`];
    return finding("migration-changed", `This migration was ${now.has(file) ? "changed" : "deleted, or its folder has another name,"} since the adoption started. It may be applied on a live database, which knows it by its folder and its contents.`, `Restore it: git show ${state.startCommit.slice(0, 12)}:./${was} > ${is}`, is);
  });
  const folder = (file: string) => file.slice(MIGRATIONS.length).split("/")[0];
  const last = [...old.keys()].filter((file) => file.endsWith("/migration.sql")).map(folder).sort().pop();
  for (const file of now.keys()) {
    if (last && file.endsWith("/migration.sql") && !old.has(file) && folder(file) < last) findings.push(finding("migration-order", `This new migration comes before ${last}, which may be applied on a live database already.`, "Give its folder a later timestamp.", `${inside(backend)}${file}`));
  }
  return findings;
}

/** The models, enums and other blocks of a Prisma schema by name, without comments and layout. The generators are how, not what. */
function schemaBlocks(schema: string): Map<string, string> {
  const blocks = new Map<string, string>();
  for (const [, kind, name, body] of schema.replace(/^\s*\/\/.*$/gm, "").matchAll(/^(model|enum|type|view)\s+(\w+)\s*\{([^]*?)^\}/gm)) {
    blocks.set(`${kind} ${name}`, body.split("\n").map((line) => line.replace(/\s\/\/.*$/, "").trim().replace(/\s+/g, " ")).filter(Boolean).join("\n"));
  }
  return blocks;
}

/**
 * The tables are what they were: every model of the old schema is there as it
 * was. When somebody added a migration of their own meanwhile, the schema
 * changed with it, and the migration is what to read: compare lists it.
 */
export function schemaFindings(root: string, state: ExpressWebState): Finding[] {
  const { backend } = placesOf(root, state);
  const file = `${inside(backend)}prisma/schema.prisma`;
  const names = (commit: string, folder: string) => git(root, "ls-tree", "--name-only", commit, `${inside(folder)}${MIGRATIONS}`).output.split("\n").filter(Boolean).map((name) => path.posix.basename(name));
  const old = new Set(names(state.startCommit, state.layout.backend));
  if (names("HEAD", backend).some((name) => !old.has(name) && !PRAXIS_MIGRATION.test(name))) return [];
  const was = schemaBlocks(git(root, "show", `${state.startCommit}:./${inside(state.layout.backend)}prisma/schema.prisma`).output);
  const is = schemaBlocks(readText(path.join(root, file)) ?? "");
  const changed = [...was].filter(([name, body]) => is.get(name) !== body).map(([name]) => name);
  return changed.length ? [finding("schema-changed", `The schema is not what it was: ${changed.join(", ")} ${changed.length === 1 ? "is" : "are"} changed or gone. An adoption changes no table, and there is no migration for it.`, `Put ${changed.length === 1 ? "it" : "them"} back: git show ${state.startCommit.slice(0, 12)}:./${inside(state.layout.backend)}prisma/schema.prisma prints the old schema. Only the generator, comments and Praxis's own model may differ.`, file)] : [];
}

/* ------------------------------------------------------------ business logic */

/** Compares the backend's functions; the frontend's files are the same ones. */
export async function compareBackend(root: string, state: ExpressWebState, foundation: Tree): Promise<LogicReport> {
  const [was, is] = [inside(state.layout.backend), `${BACKEND}/`];
  if (state.layout.install !== "one-package") return movedLogic(root, state, foundation, (file) => file.startsWith(was) || file.startsWith(is));
  const { files, shared } = frontendBefore(root, state);
  const screens = new Set(files.map(({ file }) => file).filter((file) => !shared.has(file)));
  return movedLogic(root, state, foundation, (file) => !screens.has(file) && !file.startsWith(`${FRONTEND}/`));
}

/** Start commands that are not what they were, in the backend's package.json and at the root. */
export async function commandsNow(root: string, state: ExpressWebState): Promise<ChangedCommand[]> {
  const { backend } = placesOf(root, state);
  const lists = [[`${inside(state.layout.backend)}package.json`, state.layout.install === "one-package" ? "package.json" : `${inside(backend)}package.json`], ["package.json", "package.json"]];
  const found = await Promise.all(lists.filter(([, is], index) => existsSync(path.join(root, is)) && lists.findIndex((item) => item[1] === is) === index).map(([was, is]) => changedCommands(root, state, was, is)));
  return found.flat();
}

/* ------------------------------------------------------------ the generators */

const inBackend = (items: Finding[]): Finding[] => items.map((item) => (item.file?.startsWith("src/") ? { ...item, file: `${BACKEND}/${item.file}` } : item));

export const anchors = async (copy: string): Promise<Finding[]> => inBackend(await anchorFindings(copy));
export async function generate(copy: string): Promise<{ named: string; findings: Finding[] }> {
  const { named, findings } = await generateAll(copy);
  return { named, findings: inBackend(findings) };
}
