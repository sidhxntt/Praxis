import { describe, expect, it } from "vitest";
import { JOBS } from "../../src/jobs/worker.js";
import { resolveSmtp } from "../../src/platform/mailer.js";
import { testConfig } from "../support/app.js";

const smtp = (env: Record<string, string>) =>
  testConfig({ SMTP_HOST: "smtp.example.net", EMAIL_FROM: "Acme <noreply@acme.test>", ...env }).smtp;

describe("the SMTP settings the worker sends with", () => {
  it("default to port 587 with STARTTLS required", () => {
    expect(resolveSmtp(smtp({}), false)).toMatchObject({
      host: "smtp.example.net",
      port: 587,
      secure: false,
      requireTls: true,
      from: "Acme <noreply@acme.test>",
    });
    expect(resolveSmtp(smtp({ SMTP_PORT: "465" }), true)).toMatchObject({ secure: true, requireTls: false });
    expect(resolveSmtp(smtp({ SMTP_PORT: "1025", SMTP_USE_TLS: "false" }), false)).toMatchObject({ requireTls: false });
  });

  it("need SMTP_HOST and EMAIL_FROM, naming the variable", () => {
    expect(() => resolveSmtp(testConfig({ EMAIL_FROM: "noreply@acme.test" }).smtp, false)).toThrow("SMTP_HOST is required to send email");
    expect(() => resolveSmtp(testConfig({ SMTP_HOST: "smtp.example.net" }).smtp, false)).toThrow("EMAIL_FROM is required");
    expect(() => testConfig({ EMAIL_FROM: "nobody" })).toThrow("EMAIL_FROM");
    expect(() => testConfig({ SMTP_USE_TLS: "yes" })).toThrow("SMTP_USE_TLS");
  });

  it("take both credentials or neither", () => {
    expect(() => resolveSmtp(smtp({ SMTP_USERNAME: "mailer" }), false)).toThrow("SMTP_PASSWORD must be set together");
    expect(resolveSmtp(smtp({ SMTP_USERNAME: "mailer", SMTP_PASSWORD: "app-password" }), false).auth).toEqual({
      user: "mailer",
      pass: "app-password",
    });
  });

  it("refuse, in production, to send credentials without TLS", () => {
    const plain = smtp({ SMTP_USERNAME: "mailer", SMTP_PASSWORD: "app-password", SMTP_USE_TLS: "false", SMTP_PORT: "25" });
    expect(() => resolveSmtp(plain, true)).toThrow("SMTP_USE_TLS must be true in production");
    expect(() => resolveSmtp(plain, false)).not.toThrow();
    // A local relay without credentials (Mailpit in Compose) needs no TLS.
    expect(() => resolveSmtp(smtp({ SMTP_USE_TLS: "false", SMTP_PORT: "1025" }), true)).not.toThrow();
  });
});

describe("the worker", () => {
  it("registers the email job", () => {
    expect(JOBS).toHaveProperty(["notifications.sendEmail"]);
  });
});
