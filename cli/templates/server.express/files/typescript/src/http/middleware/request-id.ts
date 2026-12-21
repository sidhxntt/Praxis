import { randomUUID } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { Logger } from "../../platform/logger.js";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** This request's ID: echoed in X-Request-ID, every log line and every error envelope. */
      id: string;
      /** A logger that adds the request ID to every line. */
      log: Logger;
    }
  }
}

export const REQUEST_ID_HEADER = "X-Request-ID";

/** Letters, digits and . _ : - only, so an incoming ID cannot forge log lines or headers. */
const VALID_REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Gives every request an ID. An incoming X-Request-ID is kept only when the
 * request came through a trusted proxy (TRUSTED_PROXIES, Express's
 * "trust proxy" setting); otherwise a new UUID is generated, so clients
 * cannot choose the ID that appears in your logs.
 */
export function requestId(logger: Logger): RequestHandler {
  return (request, response, next) => {
    const incoming = request.get(REQUEST_ID_HEADER);
    const id = incoming && VALID_REQUEST_ID.test(incoming) && fromTrustedProxy(request) ? incoming : randomUUID();
    request.id = id;
    request.log = logger.child({ requestId: id });
    response.setHeader(REQUEST_ID_HEADER, id);
    next();
  };
}

function fromTrustedProxy(request: Request): boolean {
  // Express compiles the "trust proxy" setting into this function (app.set("trust proxy", …) in src/app.ts).
  const trust = request.app.get("trust proxy fn") as ((address: string, hop: number) => boolean) | undefined;
  const peer = request.socket.remoteAddress;
  return Boolean(trust && peer && trust(peer, 0));
}
