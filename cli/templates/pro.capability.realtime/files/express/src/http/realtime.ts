import { randomUUID } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { Router } from "express";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import type { RealtimeBroker } from "../platform/realtime.js";
import type { Logger } from "../platform/logger.js";
import { AppError, BadRequestError, type ErrorEnvelope } from "./errors.js";

/**
 * Realtime rooms over WebSocket (the realtime capability), on the same paths
 * and rules as the Go stack:
 *
 *   GET /ws/v1/rooms/{room}   room: 1 to 64 letters, digits, _ or -
 *
 * Every text message a member sends (up to 4096 bytes of UTF-8) is broadcast
 * to everyone in the room, the sender included, on every API instance (Redis
 * pub/sub, src/platform/realtime.ts). Binary or empty messages close the
 * socket (1003); a larger one closes it with 1009.
 *
 * A browser's Origin must be this API's own host or match WEBSOCKET_ORIGINS
 * (host patterns such as "app.example.com" or "*.example.com", as Go's
 * coder/websocket reads them); other origins get 403 before the upgrade.
 * Clients that send no Origin (servers, CLIs) are not browsers and are let in.
 *
 * Rooms are public broadcast channels: anyone the origin rule lets in can join
 * any room. For private rooms, authenticate the upgrade request in
 * `authorizeUpgrade` below (for example with requireAuth's token check)
 * before the socket is accepted.
 */

export const ROOM_PATH = /^\/ws\/v1\/rooms\/([^/?#]*)$/;
export const ROOM_NAME = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_MESSAGE_BYTES = 4096;
/** How often idle sockets are pinged; one that has not answered the previous ping is dropped. */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * Does `pattern` match `host`? `*` stands for any run of characters, as in
 * Go's path.Match, which coder/websocket uses; the comparison ignores case.
 */
function hostMatches(pattern: string, host: string): boolean {
  const expression = new RegExp(
    `^${pattern
      .toLowerCase()
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^/]*")}$`,
  );
  return expression.test(host.toLowerCase());
}

/**
 * The origin rule: no Origin header (not a browser), the request's own host,
 * or a WEBSOCKET_ORIGINS pattern matching the origin's host.
 */
export function isOriginAllowed(origin: string | undefined, requestHost: string | undefined, patterns: readonly string[]): boolean {
  if (!origin) return true;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  if (requestHost && host.toLowerCase() === requestHost.toLowerCase()) return true;
  return patterns.some((pattern) => hostMatches(pattern, host));
}

/** The room in a WebSocket path, or undefined when the path is not a room path. */
export function roomOf(pathname: string): string | undefined {
  const match = ROOM_PATH.exec(pathname);
  if (!match) return undefined;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]; // Malformed percent-encoding: not a valid room, which the caller refuses.
  }
}

class UpgradeRequiredError extends AppError {
  constructor() {
    super(426, "upgrade_required", "Open this path with a WebSocket client.", { headers: { Upgrade: "websocket" } });
  }
}

const invalidRoom = () => new BadRequestError("The room name must be 1 to 64 letters, digits, underscores or hyphens.", "invalid_room");

/**
 * The plain-HTTP side of the room path, for clients that did not ask for a
 * WebSocket: 400 for an invalid room, 426 Upgrade Required otherwise, in the
 * error envelope. src/server.ts adds it to the capability middleware.
 */
export function createRealtimeRouter(): Router {
  const router = Router({ strict: true, caseSensitive: true });
  router.get("/ws/v1/rooms/:room", (request, _response, next) => {
    next(ROOM_NAME.test(String(request.params.room)) ? new UpgradeRequiredError() : invalidRoom());
  });
  return router;
}

export interface RealtimeOptions {
  broker: RealtimeBroker;
  /** WEBSOCKET_ORIGINS: the host patterns browsers may connect from. */
  origins: readonly string[];
  logger: Logger;
  heartbeatIntervalMs?: number;
}

export interface RealtimeServer {
  /** Open sockets, for tests and metrics. */
  readonly connections: number;
  /** Refuses new upgrades, closes every socket with 1001 and waits for them to go. */
  close(): Promise<void>;
}

/** Writes an error envelope on a socket that has not been upgraded, then closes it. */
function refuse(socket: Duplex, status: number, code: string, message: string): void {
  const body: ErrorEnvelope = { error: { status, code, message, requestId: randomUUID() } };
  const text = JSON.stringify(body);
  const reason = { 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 503: "Service Unavailable" }[status] ?? "Error";
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(text)}\r\n` +
      `X-Request-ID: ${body.error.requestId}\r\nConnection: close\r\n\r\n${text}`,
  );
}

/** Where to check credentials for a private room; return false to refuse with 403. Rooms are public as generated. */
function authorizeUpgrade(_request: IncomingMessage, _room: string): boolean {
  return true;
}

/**
 * Accepts WebSocket upgrades on `server` for the room path; every other
 * upgrade gets 404. Call it before the server listens.
 */
export function attachRealtime(server: Server, options: RealtimeOptions): RealtimeServer {
  const { broker, origins, logger } = options;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, clientTracking: true });
  const alive = new WeakSet<WebSocket>();
  let closing = false;

  function join(socket: WebSocket, room: string): void {
    alive.add(socket);
    socket.on("pong", () => alive.add(socket));
    socket.on("error", (error) => logger.debug({ err: error, room }, "websocket error"));
    const deliver = (message: string) => {
      if (socket.readyState === socket.OPEN) socket.send(message);
    };
    // Messages are published only once this socket's subscription is in place, as on Go.
    const subscription = broker.subscribe(room, deliver);
    subscription.catch((error: unknown) => {
      logger.warn({ err: error, room }, "realtime subscription failed");
      socket.close(1011, "realtime unavailable");
    });
    socket.on("message", (data: RawData, isBinary: boolean) => {
      const text = isBinary ? "" : data.toString();
      if (!text) {
        socket.close(1003, "text messages only");
        return;
      }
      void subscription
        .then(() => broker.publish(room, text))
        .catch((error: unknown) => {
          logger.warn({ err: error, room }, "realtime publish failed");
          socket.close(1011, "realtime unavailable");
        });
    });
    socket.on("close", () => {
      void subscription.then((unsubscribe) => unsubscribe()).catch(() => undefined);
    });
  }

  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on("error", () => socket.destroy());
    if (closing) return refuse(socket, 503, "unavailable", "The server is shutting down.");
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    const room = roomOf(pathname);
    if (room === undefined) return refuse(socket, 404, "not_found", "No WebSocket endpoint at this path.");
    if (!ROOM_NAME.test(room)) return refuse(socket, 400, "invalid_room", invalidRoom().message);
    if (!isOriginAllowed(request.headers.origin, request.headers.host, origins) || !authorizeUpgrade(request, room)) {
      return refuse(socket, 403, "forbidden", "This origin may not open a WebSocket here.");
    }
    sockets.handleUpgrade(request, socket, head, (accepted) => join(accepted, room));
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.has(socket)) {
        socket.terminate();
        continue;
      }
      alive.delete(socket);
      socket.ping();
    }
  }, options.heartbeatIntervalMs ?? HEARTBEAT_INTERVAL_MS);
  heartbeat.unref();

  return {
    get connections() {
      return sockets.clients.size;
    },
    async close() {
      closing = true;
      clearInterval(heartbeat);
      const open = [...sockets.clients];
      await Promise.all(
        open.map(
          (socket) =>
            new Promise<void>((resolve) => {
              if (socket.readyState === socket.CLOSED) return resolve();
              // A client that does not answer the close frame is cut off after 2 s.
              const timer = setTimeout(() => socket.terminate(), 2_000);
              socket.once("close", () => {
                clearTimeout(timer);
                resolve();
              });
              socket.close(1001, "server shutting down");
            }),
        ),
      );
      await new Promise<void>((resolve) => sockets.close(() => resolve()));
    },
  };
}
