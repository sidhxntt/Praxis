import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLogger } from "../../src/platform/logger.js";
import { createMailer, type Mailer } from "../../src/platform/mailer.js";
import { createJobQueue, createJobWorker, type JobQueue, type JobWorker } from "../../src/platform/queue.js";
import { notificationsJobs, queueEmail } from "../../src/modules/notifications/index.js";
import { integrationConfig } from "./support.js";

// A real SMTP server (Mailpit) and its HTTP API, as the generated CI starts them.
for (const key of ["REDIS_URL", "SMTP_HOST", "SMTP_PORT", "MAILPIT_URL"]) {
  if (!process.env[key]) {
    throw new Error(
      `The email-tasks integration tests need ${key}. Start Mailpit with docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit:v1.27.8 and set SMTP_HOST=localhost SMTP_PORT=1025 MAILPIT_URL=http://localhost:8025`,
    );
  }
}

const logger = createLogger({ level: "silent", service: "test" });
const config = integrationConfig({
  REDIS_URL: process.env.REDIS_URL!,
  JOBS_QUEUE: `test-${randomUUID()}`,
  SMTP_HOST: process.env.SMTP_HOST!,
  SMTP_PORT: process.env.SMTP_PORT!,
  SMTP_USE_TLS: "false",
  EMAIL_FROM: "Praxis tests <noreply@praxis.test>",
});

let mailer: Mailer;
let queue: JobQueue;
let worker: JobWorker;

/** The messages Mailpit holds for a subject. */
async function delivered(subject: string): Promise<Array<{ Subject: string; To: Array<{ Address: string }>; From: { Address: string } }>> {
  const query = encodeURIComponent(`subject:"${subject}"`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await fetch(`${process.env.MAILPIT_URL}/api/v1/search?query=${query}`);
    const body = (await response.json()) as {
      messages?: Array<{ Subject: string; To: Array<{ Address: string }>; From: { Address: string } }>;
    };
    if (body.messages?.length) return body.messages;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return [];
}

beforeAll(async () => {
  mailer = createMailer(config.smtp, false, logger);
  await mailer.start!();
  queue = createJobQueue(config.jobs, config.redis, logger);
  await queue.start!();
  worker = createJobWorker({
    jobs: config.jobs,
    redis: config.redis,
    handlers: { "notifications.sendEmail": notificationsJobs.sendEmail },
    context: { logger, mailer },
    logger,
  });
  await worker.start();
});

afterAll(async () => {
  await worker?.close();
  await queue?.stop!();
  await mailer?.stop!();
});

describe("email through a queued job (Nodemailer, SMTP)", () => {
  it("sends directly through the mailer", async () => {
    const subject = `direct ${randomUUID()}`;
    await mailer.send({ to: ["ada@example.com"], subject, text: "Hello" });
    const [message] = await delivered(subject);
    expect(message).toMatchObject({ Subject: subject, From: { Address: "noreply@praxis.test" } });
  });

  it("queues an email that the worker sends, once per job ID", async () => {
    const subject = `queued ${randomUUID()}`;
    const jobId = `welcome-${randomUUID()}`;
    const id = await queueEmail(queue, { to: ["grace@example.com", "alan@example.com"], subject, text: "Welcome" }, { jobId });
    expect(await queueEmail(queue, { to: "grace@example.com", subject, text: "Welcome" }, { jobId })).toBe(id);
    const messages = await delivered(subject);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.To.map((to) => to.Address).sort()).toEqual(["alan@example.com", "grace@example.com"]);
    expect((await queue.inspect(id))?.state).toBe("completed");
  });

  it("fails startup when the SMTP server is unreachable", async () => {
    const unreachable = createMailer({ ...config.smtp, port: 1, connectTimeoutMs: 1_000 }, false, logger);
    await expect(unreachable.start!()).rejects.toThrow();
  });
});
