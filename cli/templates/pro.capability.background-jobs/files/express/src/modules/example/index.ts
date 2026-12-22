/**
 * The example module (the background-jobs capability): one job to copy from,
 * registered with the worker as "example.process". Other modules and
 * src/jobs import it only from here. Delete the module, its line in
 * src/jobs/worker.ts and its test once your first real job exists.
 */
export { exampleJobs, type JobContext } from "./jobs.js";
// @praxis:exports
