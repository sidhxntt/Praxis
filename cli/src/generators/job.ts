import { ChangeSet, hasAnchor } from "./changes";
import { checkFeatureName, checkJobName, kebabCase } from "./names";
import { ginJob } from "./gin";
import { isConvexProject, loadGeneratorProject } from "./project";
import { generateConvexJob } from "./convex/generate";
import { alreadyExists, finish, GeneratorOptions, importPath, layerFolder, wireAt } from "./shared";
import { isSupabaseProject } from "./supabase/project";
import { GeneratorError, GeneratorResult } from "./types";
import { generateDjangoJob, isDjango } from "./django";

export interface JobOptions extends GeneratorOptions {
  /** --schedule: a five-field cron expression, run by the scheduler. */
  schedule?: string;
  /** --function (Supabase): the Edge Function pg_cron calls instead of a new RPC. */
  function?: string;
}

/** Checks a five-field cron expression (minute hour day-of-month month day-of-week). */
export function checkSchedule(value: string): string {
  const fields = value.trim().split(/\s+/);
  if (fields.length !== 5 || fields.some((field) => !/^[0-9*/,-]+$/.test(field) && !/^[A-Za-z]{3}(-[A-Za-z]{3})?$/.test(field))) {
    throw new GeneratorError(
      "usage",
      `--schedule "${value}" is not a five-field cron expression (minute hour day-of-month month day-of-week), such as "0 3 * * *" for 03:00 every day.`,
    );
  }
  return fields.join(" ");
}

/**
 * `praxiflow add job <module> <name> [--schedule "0 3 * * *"]` on Express:
 * a task in the module's jobs.ts, exported from its index.ts, registered
 * with the worker (src/jobs/worker.ts, at @praxis:jobs) and, with
 * --schedule, with the scheduler (src/jobs/scheduler.ts, at
 * @praxis:schedules), and a test.
 *
 * It needs the background-jobs capability (scheduled-jobs with --schedule):
 * they write the worker and the scheduler. It refuses, naming the
 * capability, when the architecture record does not list it.
 */
export async function generateJob(module: string, name: string, options: JobOptions = {}): Promise<GeneratorResult> {
  // On Supabase a job has no module: pg_cron calls an RPC or a function (the MCP tool passes the name twice).
  if (await isSupabaseProject(options.cwd ?? process.cwd())) {
    return (await import("./supabase/generators")).generateSupabaseJob(name || module, options);
  }
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "job");
  const schedule = options.schedule === undefined ? undefined : checkSchedule(options.schedule);
  if (isConvexProject(project)) return generateConvexJob(project, module, name, options, schedule);
  const feature = checkFeatureName(module, "module");
  const job = checkJobName(name);
  const capability = schedule ? "scheduled-jobs" : "background-jobs";
  const capabilities = project.record.capabilities;
  if (!capabilities.includes(capability)) {
    throw new GeneratorError(
      "capability_missing",
      `praxiflow add job${schedule ? " --schedule" : ""} needs the ${capability} capability, which writes the ${schedule ? "scheduler" : "worker"} the job is registered with, and this project does not have it ` +
        `(praxis.architecture.json lists: ${capabilities.length ? capabilities.join(", ") : "no capabilities"}). ` +
        `Generate the project with --capabilities ${capability} (it brings the ${schedule ? "worker and the scheduler" : "worker"}); praxiflow add does not add a capability to an existing project yet. Nothing was written.`,
    );
  }
  if (isDjango(project)) return generateDjangoJob(project, module, name, schedule, options);
  if (!project.features.includes(feature)) {
    throw new GeneratorError(
      "usage",
      `There is no module ${feature} in ${project.path(project.modulesRoot)}${project.features.length ? ` (modules: ${project.features.join(", ")})` : ""}. Create it with: praxiflow add resource ${feature}`,
    );
  }
  if (project.record.architecture === "server" && project.record.stack === "gin") return ginJob(project, feature, job, schedule, options);
  const changes = new ChangeSet(project.root);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  const jobsDir = layerFolder(project, "jobs", "src/jobs");
  const platformDir = layerFolder(project, "platform", "src/platform");
  const collection = `${feature.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase())}Jobs`;
  const id = `${feature}.${job}`;
  const jobsFile = project.path(`${moduleDir}/jobs.ts`);
  const indexFile = project.path(`${moduleDir}/index.ts`);
  const workerFile = project.path(`${jobsDir}/worker.ts`);
  const schedulerFile = project.path(`${jobsDir}/scheduler.ts`);

  // The worker (and scheduler) must have the anchors the capability writes.
  const missing: string[] = [];
  const targets: Array<[string, string[]]> = [[workerFile, ["imports", "jobs"]], [indexFile, ["exports"]]];
  if (schedule) targets.push([schedulerFile, ["imports", "schedules"]]);
  for (const [file, anchors] of targets) {
    const text = await changes.read(file);
    if (text === undefined) missing.push(`${file} (missing)`);
    else for (const anchor of anchors) if (!hasAnchor(text, anchor)) missing.push(`${file} (@praxis:${anchor})`);
  }
  if (missing.length) {
    throw new GeneratorError("missing_anchor", `The job generator wires into ${missing.join(", ")}, which ${missing.length === 1 ? "is" : "are"} not there. Restore the anchor comments (praxiflow diff shows the foundation's version). Nothing was written.`);
  }

  // jobs.ts: created with the module's first job.
  let jobs = await changes.read(jobsFile);
  if (jobs === undefined) {
    jobs = renderJobsFile(feature, collection, importPath(`${moduleDir}/jobs.ts`, `${platformDir}/logger.js`));
    await changes.create(jobsFile, jobs);
  } else if (!hasAnchor(jobs, "jobs")) {
    throw new GeneratorError("missing_anchor", `${jobsFile} has no @praxis:jobs anchor inside ${collection}, so the job cannot be added. Restore it. Nothing was written.`);
  }
  if (new RegExp(`^\\s*(async\\s+)?${job}\\s*\\(`, "m").test(jobs)) {
    throw alreadyExists(`The job ${id} in ${jobsFile}`, "Choose another name.");
  }
  const when = schedule ? ` (on the schedule "${schedule}")` : "";
  await wireAt(changes, jobsFile, "jobs", [
    `/** ${id}${when}. Replace the body with the task; it must be safe to run twice. */`,
    `async ${job}(payload: unknown, context: JobContext): Promise<void> {`,
    `  context.logger.info({ job: "${id}", payload }, "job ran");`,
    "},",
    "",
  ], "the task goes there");

  const index = (await changes.read(indexFile))!;
  if (!new RegExp(`\\b${collection}\\b`).test(index)) {
    await wireAt(changes, indexFile, "exports", [`export { ${collection}, type JobContext } from "./jobs.js";`], "the module's jobs are exported there");
  }
  const modulePublic = importPath(`${jobsDir}/worker.ts`, `${moduleDir}/index.js`);
  const worker = (await changes.read(workerFile))!;
  if (worker.includes(`"${id}"`)) throw alreadyExists(`The job ${id} in ${workerFile}`, "Choose another name.");
  if (!new RegExp(`\\b${collection}\\b`).test(worker)) {
    await wireAt(changes, workerFile, "imports", [`import { ${collection} } from "${modulePublic}";`], "the module's jobs are imported there");
  }
  await wireAt(changes, workerFile, "jobs", [`"${id}": ${collection}.${job},`], "the worker registers each job there");
  if (schedule) {
    const scheduler = (await changes.read(schedulerFile))!;
    if (!new RegExp(`\\b${collection}\\b`).test(scheduler)) {
      await wireAt(changes, schedulerFile, "imports", [`import { ${collection} } from "${importPath(`${jobsDir}/scheduler.ts`, `${moduleDir}/index.js`)}";`], "the module's jobs are imported there");
    }
    await wireAt(changes, schedulerFile, "schedules", [`{ name: "${id}", cron: "${schedule}", run: ${collection}.${job} },`], "the scheduler lists each schedule there");
  }

  const testFile = project.path(`${moduleDir}/${kebabCase(job)}.job.test.ts`);
  await changes.create(testFile, [
    'import { describe, expect, it } from "vitest";',
    `import { createLogger } from "${importPath(`${moduleDir}/jobs.ts`, `${platformDir}/logger.js`)}";`,
    `import { ${collection} } from "./jobs.js";`,
    "",
    `describe("job ${id}", () => {`,
    '  it("runs with a payload and a context", async () => {',
    '    const logger = createLogger({ level: "silent", service: "test" });',
    `    await expect(${collection}.${job}({}, { logger })).resolves.toBeUndefined();`,
    "  });",
    "});",
    "",
  ].join("\n"));

  return finish("job", project, changes, options, {
    module: feature,
    summary: { job: id },
    notes: [],
    nextSteps: [
      `Write the task in ${jobsFile} (${job}) and its test in ${testFile}.`,
      `Check the project: ${project.record.commands.verify}`,
    ],
  });
}

function renderJobsFile(feature: string, collection: string, logger: string): string {
  return [
    `import type { Logger } from "${logger}";`,
    "// @praxis:imports",
    "",
    "/**",
    ` * Background tasks the ${feature} module owns. The worker (src/jobs/worker.ts)`,
    " * registers each one as \"<module>.<name>\", and the scheduler",
    " * (src/jobs/scheduler.ts) runs the scheduled ones. A task gets its payload",
    " * and a context, and must be safe to run twice: jobs are retried.",
    " */",
    "",
    "export interface JobContext {",
    "  logger: Logger;",
    "}",
    "",
    `export const ${collection} = {`,
    "  // @praxis:jobs",
    "};",
    "",
  ].join("\n");
}
