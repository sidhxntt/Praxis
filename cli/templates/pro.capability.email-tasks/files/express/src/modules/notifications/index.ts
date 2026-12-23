/**
 * The notifications module's public entry (the email-tasks capability): other
 * modules queue email with queueEmail(deps.queue, message), and the worker
 * sends it with notificationsJobs.sendEmail.
 */
export { notificationsJobs, type JobContext } from "./jobs.js";
export { queueEmail, SEND_EMAIL_JOB } from "./service.js";
export type { EmailMessage } from "./schemas.js";
// @praxis:exports
