import { createTransport } from "nodemailer";
import { ConfigError, type AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * SMTP with Nodemailer (the email-tasks capability). Email is never sent from
 * a request: a module queues it (the notifications module's queueEmail) and
 * the worker sends it with this adapter, so a slow or failing SMTP server
 * delays a job, which is retried, instead of a response.
 *
 * The worker creates the mailer at startup: it refuses to start without
 * SMTP_HOST and EMAIL_FROM, and in production refuses to send credentials over
 * a connection without TLS. `start` checks that the server accepts a
 * connection (and the credentials); `stop` closes it.
 */

export type SmtpConfig = AppConfig["smtp"];

export interface SmtpSettings {
  host: string;
  port: number;
  /** Implicit TLS (port 465). */
  secure: boolean;
  /** STARTTLS is required before anything else is sent (SMTP_USE_TLS=true). */
  requireTls: boolean;
  auth?: { user: string; pass: string };
  from: string;
  connectTimeoutMs: number;
}

export interface OutgoingEmail {
  to: string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface Mailer extends LifecycleComponent {
  /** Sends one message; resolves with the server's message ID. */
  send(message: OutgoingEmail): Promise<{ messageId: string }>;
}

/** The SMTP settings the worker sends with; throws ConfigError naming the variable at fault. */
export function resolveSmtp(config: SmtpConfig, isProduction: boolean): SmtpSettings {
  if (!config.host) throw new ConfigError("SMTP_HOST", "is required to send email (the worker sends notifications.sendEmail jobs)");
  if (!config.from) throw new ConfigError("EMAIL_FROM", 'is required to send email: the From address, such as "Acme <noreply@acme.com>"');
  if ((config.username === undefined) !== (config.password === undefined)) {
    throw new ConfigError(
      config.username === undefined ? "SMTP_USERNAME" : "SMTP_PASSWORD",
      "must be set together with the other SMTP credential",
    );
  }
  const secure = config.port === 465;
  if (isProduction && config.username !== undefined && !secure && !config.useTls) {
    throw new ConfigError(
      "SMTP_USE_TLS",
      "must be true in production when SMTP_USERNAME is set, so credentials never cross an unencrypted connection (or use port 465, implicit TLS)",
    );
  }
  return {
    host: config.host,
    port: config.port,
    secure,
    requireTls: !secure && config.useTls,
    ...(config.username !== undefined && config.password !== undefined ? { auth: { user: config.username, pass: config.password } } : {}),
    from: config.from,
    connectTimeoutMs: config.connectTimeoutMs,
  };
}

export function createMailer(config: SmtpConfig, isProduction: boolean, logger: Logger): Mailer {
  const settings = resolveSmtp(config, isProduction);
  let transport: ReturnType<typeof createTransport> | undefined;

  return {
    name: "mailer",
    async start() {
      transport = createTransport({
        host: settings.host,
        port: settings.port,
        secure: settings.secure,
        requireTLS: settings.requireTls,
        ...(settings.auth ? { auth: settings.auth } : {}),
        connectionTimeout: settings.connectTimeoutMs,
        greetingTimeout: settings.connectTimeoutMs,
        socketTimeout: 60_000,
      });
      // Fails startup when the server is unreachable or refuses the credentials.
      await transport.verify();
      logger.info({ host: settings.host, port: settings.port, tls: settings.secure || settings.requireTls }, "mailer connected");
    },
    async stop() {
      transport?.close();
      transport = undefined;
    },
    async send(message) {
      if (!transport) throw new Error("the mailer is not started; the worker's lifecycle starts it");
      const info = await transport.sendMail({
        from: settings.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      });
      return { messageId: String(info.messageId) };
    },
  };
}
