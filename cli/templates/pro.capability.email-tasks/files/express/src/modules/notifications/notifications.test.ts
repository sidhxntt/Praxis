import { describe, expect, it } from "vitest";
import { ValidationError } from "../../http/errors.js";
import { createLogger } from "../../platform/logger.js";
import type { OutgoingEmail } from "../../platform/mailer.js";
import { PermanentJobError } from "../../platform/queue.js";
import { notificationsJobs, queueEmail, SEND_EMAIL_JOB } from "./index.js";

const logger = createLogger({ level: "silent", service: "test" });

function fakeQueue() {
  const added: Array<{ name: string; payload: unknown; options: unknown }> = [];
  return {
    added,
    async enqueue(name: string, payload: unknown, options?: unknown) {
      added.push({ name, payload, options });
      return `job-${added.length}`;
    },
  };
}

describe("queueEmail", () => {
  it("validates the message and queues one sendEmail job for the worker", async () => {
    const queue = fakeQueue();
    const id = await queueEmail(queue, { to: "ada@example.com", subject: " Welcome ", text: "Hello" }, { jobId: "welcome-1" });
    expect(id).toBe("job-1");
    expect(queue.added).toEqual([
      {
        name: SEND_EMAIL_JOB,
        payload: { to: ["ada@example.com"], subject: "Welcome", text: "Hello" },
        options: { jobId: "welcome-1" },
      },
    ]);
  });

  it("refuses an invalid message with a 422 naming the field, and queues nothing", async () => {
    const queue = fakeQueue();
    const failure = queueEmail(queue, { to: "not-an-address", subject: "Hi", text: "Hello" });
    await expect(failure).rejects.toBeInstanceOf(ValidationError);
    await expect(queueEmail(queue, { to: [], subject: "Hi", text: "Hello" })).rejects.toMatchObject({ status: 422 });
    expect(queue.added).toEqual([]);
  });
});

describe("job notifications.sendEmail", () => {
  it("sends the queued email through the mailer", async () => {
    const sent: OutgoingEmail[] = [];
    const mailer = {
      async send(message: OutgoingEmail) {
        sent.push(message);
        return { messageId: "<1@test>" };
      },
    };
    await notificationsJobs.sendEmail({ to: ["ada@example.com"], subject: "Welcome", text: "Hello" }, { logger, mailer });
    expect(sent).toEqual([{ to: ["ada@example.com"], subject: "Welcome", text: "Hello" }]);
  });

  it("fails an invalid payload at once and lets an SMTP failure be retried", async () => {
    const mailer = {
      async send(): Promise<{ messageId: string }> {
        throw new Error("421 try again later");
      },
    };
    await expect(notificationsJobs.sendEmail({ subject: "x" }, { logger, mailer })).rejects.toBeInstanceOf(PermanentJobError);
    const transient = notificationsJobs.sendEmail({ to: "ada@example.com", subject: "Hi", text: "Hello" }, { logger, mailer });
    await expect(transient).rejects.toThrow("421 try again later");
    await expect(transient).rejects.not.toBeInstanceOf(PermanentJobError);
  });
});
