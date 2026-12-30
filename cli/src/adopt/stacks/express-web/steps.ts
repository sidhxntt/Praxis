import path from "node:path";
import type { FeatureStep } from "../../../cli/feature";
import { praxisVersion } from "../../../config/record";
import { BEHAVIOUR } from "../../behaviour";
import { REPOSITORY, repositorySteps, workflowFor } from "../../folder";
import type { LogicReport } from "../../logic";
import { below } from "../../repository";
import { ADOPTION_FILE, ChangedCommand, HandoverPlace } from "../../stack";
import type { ExpressPlan } from "../express/foundation";
import { behaviourSteps as expressBehaviour, finishedSteps as expressFinished, foundationSteps as expressFoundation, handoverSteps as expressHandover, moveSteps as expressMove } from "../express/steps";
import type { ExpressWebDetected } from "./detect";
import { BACKEND, FRONTEND, inside } from "./project";
import type { ExpressWebState } from "./state";

/*
 * What the agent of an Express project with a frontend does: Express's own
 * steps, with the backend's folder in their paths, and what the frontend and
 * the two folders need.
 */

const listed = (items: readonly string[], none: string) => (items.length === 0 ? none : `${items.slice(0, 12).join(", ")}${items.length > 12 ? ` and ${items.length - 12} more` : ""}`);
const named = (folder: string) => (folder ? `${folder}/` : "the root");

/** Express's steps name files of the backend. */
const prefixed = (file: string, folder: string) => file.split(", ").map((name) => (name === ADOPTION_FILE || name.startsWith("the ") || path.isAbsolute(name) ? name : `${inside(folder)}${name}`)).join(", ");
const inFolder = (steps: readonly FeatureStep[], folder: string): FeatureStep[] => steps.map((step) => (step.file && !step.file.startsWith(BEHAVIOUR) ? { ...step, file: prefixed(step.file, folder) } : step));

export function behaviourSteps(state: ExpressWebState): FeatureStep[] {
  const { layout, frontend } = state;
  const steps = expressBehaviour(state);
  const empty = Object.entries(frontend.environment).filter(([, value]) => value === "").map(([name]) => name);
  const at = steps.findIndex((step) => step.file?.startsWith(BEHAVIOUR));
  steps.splice(at, 0,
    { file: ADOPTION_FILE, do: `"app" and "routes" are about the backend, in ${named(layout.backend)}${layout.backend ? ": its commands run there. The behaviour tests go in test/behaviour at the project's root, beside the two folders" : ""}. If the backend also answers with pages of the frontend, list those addresses too: / and the others it answers, and its files, as in GET /assets/*file.` },
    {
      file: ADOPTION_FILE,
      do: `Check "frontend": ${frontend.build ? `${frontend.build} builds it in ${named(frontend.folder)} and writes ${frontend.output}/` : "it has no build command"}. Its pages: ${listed(frontend.pages, "none were found")}. Its requests: ${listed(frontend.requests, "none were found")}. Correct "build" and "output" when they are wrong.${empty.length ? ` Give a test value under its "environment" to the variables its build reads: ${empty.join(", ")}. They end up in what is built, so never a secret.` : ""} adopt builds it on the old code and compares every later build with that, file by file. No test here looks at a screen, so its code does not change at all in an adoption: every file, page and request is compared with today's.`,
    });
  return steps;
}

export function foundationSteps(state: ExpressWebState, plan: ExpressPlan, detected: ExpressWebDetected): FeatureStep[] {
  const { backend } = detected;
  const split = state.layout.install === "one-package";
  const written = split ? `${BACKEND}/` : inside(backend);
  const files = [...below(new Map((state.foundation ?? []).map((file) => [file, true])), written).keys()];
  const steps = inFolder(expressFoundation({ ...state, foundation: files }, plan, detected.packageManager), backend);
  return steps.map((step) => (split && step.file === ".gitignore" ? { ...step, code: `${BACKEND}/src/generated/` } : detected.install === "workspace" && step.file?.endsWith("package.json") ? { ...step, do: step.do.replace("run ", "at the project's root, run ") } : step));
}

/** Files outside the two folders that name one of them. */
const outside = (deployment: readonly string[], folders: readonly string[]) => deployment.filter((file) => !folders.some((folder) => folder && file.startsWith(`${folder}/`)));

export function moveSteps(state: ExpressWebState, reference: string, detected: ExpressWebDetected): FeatureStep[] {
  const { layout, frontend } = state;
  const split = layout.install === "one-package";
  const express = expressMove({ ...state, folder: undefined }, path.join(reference, BACKEND), { deployment: [] });
  const [rule, , ...rest] = express;
  const names = outside(detected.deployment, [layout.backend, frontend.folder]);
  const serves = state.routes.some((route) => route.method === "GET" && (route.path.includes("*") || frontend.pages.includes(route.path)));
  const moved = layout.backend !== BACKEND || frontend.folder !== FRONTEND;
  const same: FeatureStep = {
    file: `${FRONTEND}/`,
    do: `Change nothing in it but the paths files are imported by, where one moved: no code, look, text, address or request, and no version of a package. adopt compares every file, page and request with the old ones and the build with the recorded one. Praxis has parts for a frontend it writes itself (a typed client, a design kit); this one does without them, and they are on the exclude list.${split ? " What its settings name (the folder of index.html, where the build goes, a proxy) may be written another way when the folders ask for it." : ""}`,
  };
  const layoutStep: FeatureStep[] = split
    ? [{
      file: `${BACKEND}/, ${FRONTEND}/, package.json`,
      do: `Split the package in two, in a commit of its own, with git mv. ${BACKEND}/ gets what the API runs, tests and builds: its code, ${"prisma/"}, prisma.config.ts and its TypeScript settings. ${FRONTEND}/ gets what a browser gets: index.html, its code, public/, and the settings of its build. Each has a package.json with the packages it uses, with the version ranges they have now. The root keeps package.json: "workspaces": ["${BACKEND}", "${FRONTEND}"] (for pnpm, packages in pnpm-workspace.yaml), and build, start and test under the names they have, each running what it ran in the folder it is in now, because a host runs them there. Keep the lockfile and run ${detected.packageManager} install: every version stays. A file both parts import goes to each that uses it. After this step, paths without a folder in the steps below are in ${BACKEND}/.`,
    }]
    : [{
      file: `${BACKEND}/, ${FRONTEND}/`,
      do: `${moved ? `${[[layout.backend, BACKEND], [frontend.folder, FRONTEND]].filter(([was, is]) => was !== is).map(([was, is]) => `git mv ${was} ${is}`).join(" and ")}, in a commit of its own with nothing else in it. Praxis's commands look for the two there and nowhere else. Every other folder stays where it is. ` : ""}${layout.install === "apart" ? "Each folder keeps its package.json, its lockfile and its commands: do not join them." : `The dependencies stay installed at the root: name the two folders in its workspaces, and keep the lockfile and its versions.`} Paths without a folder in the steps below are in ${BACKEND}/.`,
    }, ...(moved ? [{
      ...(names.length ? { file: names.join(", ") } : {}),
      do: `${names.length ? "These files name the two folders, or may. Correct the old names in them, and nothing else. " : ""}A setting that is not in the repository may name one too: the root directory, build command or Dockerfile path of a host. adopt cannot see those. Collect from the person where the API and the site are deployed, and what each setting becomes; nothing of it is changed before this is released.`,
    }] : [])];

  const adapted = rest.map((step): FeatureStep => {
    if (step.file?.startsWith("Dockerfile, docker-compose.yml")) {
      return {
        file: `${BACKEND}/Dockerfile, docker-compose.yml, ${BACKEND}/.env.example`,
        do: `Merge these with the reference's, so docker compose up at the project's root starts PostgreSQL, applies the migrations and starts the API. docker-compose.yml belongs at the root: Praxis's commands read and extend it there. If the project's own is in ${BACKEND}/, move it with git mv and correct the paths in it; begin it with "name: ${layout.backend ? path.posix.basename(layout.backend) : String(state.config.name)}" unless it has a name, or Compose would start with new, empty volumes. The image is built with ${layout.install === "apart" ? `${BACKEND}/` : "the root"} as its context${layout.install === "apart" ? ", as before" : ", where the lockfile is"}. How it is started and which port it uses must suit the present hosting. The frontend needs no service there, unless it had one.`,
      };
    }
    if (step.file?.startsWith("package.json, test/")) return { file: `${BACKEND}/package.json, ${BACKEND}/test/, and the tool settings`, do: step.do.replace(/test\/behaviour stays as it is[^]*$/, `test/behaviour stays as it is, at the project's root. Take over the rules of the reference's ${BACKEND}/.prettierignore: they leave the files Praxis writes to Praxis.`) };
    if (step.file === ADOPTION_FILE) return step;
    return step.file ? { ...step, file: prefixed(step.file, BACKEND) } : step;
  });
  const last = adapted.findIndex((step) => step.file === ADOPTION_FILE);
  adapted.splice(last, 0, ...(serves ? [{
    file: `${BACKEND}/src/http/site.ts, ${BACKEND}/src/app.ts, ${BACKEND}/Dockerfile`,
    do: `The backend answers with pages of the frontend today, and goes on doing so: a router in src/http/site.ts, which src/app.ts mounts after the API's routes and before Praxis's notFound, serves the same files with the same options, from where ${FRONTEND}/ builds them now. Give each address a router.get of its own with the path written out, and describe it in openapi/openapi.yaml, as text/html: Praxis's checks read one path a route. The image must have the files too, so the Dockerfile builds the frontend as well.`,
  }] : []), same);
  return [
    rule,
    { file: reference, do: `This folder has what Praxis writes for a new project with this configuration, but for the frontend, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. ${BACKEND}/src/modules/examples is a generated module: the shape every feature takes, with the @praxis: comments the generators need.` },
    ...layoutStep,
    ...adapted,
  ];
}

export function handoverSteps(state: ExpressWebState, commands: readonly ChangedCommand[] = [], place?: HandoverPlace<ExpressWebDetected>, logic?: LogicReport): FeatureStep[] {
  const { layout, frontend, folder } = state;
  const steps = expressHandover({ ...state, folder: undefined }, commands, undefined, logic);
  const own: FeatureStep[] = [];
  if (folder && place) {
    own.push(...repositorySteps(folder, { backend: "an Express backend and its frontend", needs: "a PostgreSQL service, DATABASE_URL, and the dependencies of both folders" }, place));
  } else {
    const from = path.join(place?.reference ?? "", REPOSITORY);
    const workflow = workflowFor(BACKEND);
    const has = place?.detected.deployment.filter((file) => file.startsWith(".github/workflows/")) ?? [];
    own.push(has.length
      ? { file: has.join(", "), do: `Add this step to the job that tests the backend, after both folders are installed. The job needs a PostgreSQL service and DATABASE_URL, as in ${path.join(from, workflow)}, which is Praxis's own workflow: use that instead if the present one does less. Correct every step that names an old path.`, code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }
      : { file: workflow, do: `Copy ${path.join(from, workflow)} here, and correct the branch in it if the main one has another name. It tests the backend, builds the frontend and runs praxiflow verify.` });
    own.push({ file: ".github/dependabot.yml", do: `Add the entries of ${path.join(from, ".github/dependabot.yml")} that are missing, if the repository uses Dependabot, and correct the folders in the ones that are there${layout.install === "apart" ? `: ${BACKEND}/ and ${FRONTEND}/ have an entry each` : ""}.` });
  }
  const last = steps.length - 1;
  steps.splice(last, 0, ...own, ...hostSteps(layout, frontend.folder));
  return steps;
}

/** What only the person can change, where the project is deployed. */
function hostSteps(layout: ExpressWebState["layout"], frontend: string): FeatureStep[] {
  const names = [[layout.backend, BACKEND], [frontend, FRONTEND]].filter(([was, is]) => was && was !== is).map(([was, is]) => `${was}/ is ${is}/ now`);
  if (names.length === 0 && layout.install !== "one-package") return [];
  return [{ do: `Tell the person: ${names.length ? `${names.join(", and ")}. ` : "The API and the site are packages of their own now, below the root. "}Every host with a root directory, a build command or a Dockerfile path that says the old place must get the new one together with the deployment that has this change, not before. List each one you know of, with the old and the new value.` }];
}

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...expressFinished(undecided),
  { do: "Before the first deployment, the person changes the settings of the hosts that name an old folder. Say in the pull request which these are." },
];
