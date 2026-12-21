import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import type { AppConfig } from "../config/index.js";
import type { Logger } from "../platform/logger.js";

export interface Listener {
  readonly server: Server;
  /** Binds the configured address; resolves with the port actually bound (PORT=0 picks a free one). */
  listen(): Promise<number>;
  /**
   * Stops accepting connections, lets in-flight requests finish for up to
   * `drainTimeoutMs`, then closes whatever is left. Idle keep-alive
   * connections are closed straight away and as each request finishes.
   */
  close(drainTimeoutMs: number): Promise<void>;
}

/**
 * The HTTP server with the timeouts from config: how long a client may take to
 * send its headers (HTTP_HEADERS_TIMEOUT_MS) and its whole request
 * (HTTP_REQUEST_TIMEOUT_MS), and how long an idle keep-alive connection stays
 * open (HTTP_KEEP_ALIVE_TIMEOUT_MS; behind a load balancer, set it above the
 * balancer's idle timeout).
 */
export function createListener(app: Express, config: AppConfig["http"], logger: Logger): Listener {
  const server = createServer(
    { headersTimeout: config.headersTimeoutMs, requestTimeout: config.requestTimeoutMs, keepAliveTimeout: config.keepAliveTimeoutMs },
    app,
  );

  return {
    server,

    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen({ port: config.port, host: config.host }, () => {
          server.off("error", reject);
          const port = (server.address() as AddressInfo).port;
          logger.info({ host: config.host ?? "all interfaces", port }, "listening");
          resolve(port);
        });
      });
    },

    close(drainTimeoutMs) {
      return new Promise((resolve, reject) => {
        if (!server.listening) {
          resolve();
          return;
        }
        const sweeper = setInterval(() => server.closeIdleConnections(), 100);
        const deadline = setTimeout(() => {
          logger.warn({ drainTimeoutMs }, "drain timeout reached; closing the remaining connections");
          server.closeAllConnections();
        }, drainTimeoutMs);
        server.close((error) => {
          clearInterval(sweeper);
          clearTimeout(deadline);
          if (error) reject(error);
          else resolve();
        });
        server.closeIdleConnections();
      });
    },
  };
}
