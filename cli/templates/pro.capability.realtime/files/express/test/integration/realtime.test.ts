import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachRealtime, type RealtimeServer } from "../../src/http/realtime.js";
import { createCache, type CacheAdapter } from "../../src/platform/cache.js";
import { createLogger } from "../../src/platform/logger.js";
import { createRealtimeBroker, type RealtimeBroker } from "../../src/platform/realtime.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing Redis fails the run instead of skipping it.
if (!process.env.REDIS_URL) {
  throw new Error("The realtime integration tests need REDIS_URL, for example: docker run -d -p 6379:6379 redis:8.8.6-alpine");
}

const logger = createLogger({ level: "silent", service: "test" });

/** One API instance: its own Redis connections, HTTP server and WebSocket rooms. */
interface Instance {
  cache: CacheAdapter;
  broker: RealtimeBroker;
  server: Server;
  realtime: RealtimeServer;
  url: string;
}

async function startInstance(): Promise<Instance> {
  const cache = createCache(integrationConfig({ REDIS_URL: process.env.REDIS_URL! }).redis, logger);
  const broker = createRealtimeBroker(cache.client, logger);
  await cache.start!();
  await broker.start!();
  const server = createServer((_request, response) => response.writeHead(404).end());
  const realtime = attachRealtime(server, { broker, origins: ["localhost:3000"], logger });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return { cache, broker, server, realtime, url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function stopInstance(instance: Instance): Promise<void> {
  await instance.realtime.close();
  await new Promise((resolve) => instance.server.close(resolve));
  await instance.broker.stop!();
  await instance.cache.stop!();
}

/** Opens a socket; resolves once open, rejects with the HTTP status when the upgrade is refused. */
function connect(url: string, origin = "http://localhost:3000"): Promise<{ socket: WebSocket; messages: string[] }> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers: { origin } });
    const messages: string[] = [];
    socket.on("message", (data) => messages.push(data.toString()));
    socket.once("open", () => resolve({ socket, messages }));
    socket.once("unexpected-response", (_request, response) => reject(new Error(`HTTP ${response.statusCode}`)));
    socket.once("error", reject);
  });
}

async function waitFor(check: () => boolean, what: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/** Sends until the receiver has a message containing `text`: the sender's subscription lands just after the handshake. */
async function deliver(sender: WebSocket, receiver: string[], text: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!receiver.some((message) => message.includes(text))) {
    if (Date.now() > deadline) throw new Error(`"${text}" was not delivered (got ${JSON.stringify(receiver)})`);
    sender.send(text);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

let first: Instance;
let second: Instance;

beforeAll(async () => {
  first = await startInstance();
  second = await startInstance();
});

afterAll(async () => {
  if (first) await stopInstance(first);
  if (second) await stopInstance(second);
});

describe("WebSocket rooms over Redis pub/sub", () => {
  it("broadcasts a member's message to everyone in the room, the sender included", async () => {
    const room = `room-${randomUUID().slice(0, 8)}`;
    const alice = await connect(`${first.url}/ws/v1/rooms/${room}`);
    const bob = await connect(`${first.url}/ws/v1/rooms/${room}`);
    await deliver(alice.socket, bob.messages, "hello bob");
    await waitFor(() => alice.messages.includes("hello bob"), "the sender's own copy");
    alice.socket.close();
    bob.socket.close();
  });

  it("delivers across API instances, and only within the room", async () => {
    const room = `room-${randomUUID().slice(0, 8)}`;
    const sender = await connect(`${first.url}/ws/v1/rooms/${room}`);
    const remote = await connect(`${second.url}/ws/v1/rooms/${room}`);
    const elsewhere = await connect(`${second.url}/ws/v1/rooms/${room}-other`);
    await deliver(sender.socket, remote.messages, "across instances");
    expect(elsewhere.messages).toEqual([]);
    for (const client of [sender, remote, elsewhere]) client.socket.close();
  });

  it("refuses a foreign origin (403), an invalid room (400) and other paths (404) before the upgrade", async () => {
    await expect(connect(`${first.url}/ws/v1/rooms/lobby`, "https://foreign.example")).rejects.toThrow("HTTP 403");
    await expect(connect(`${first.url}/ws/v1/rooms/not%20valid`)).rejects.toThrow("HTTP 400");
    await expect(connect(`${first.url}/ws/v1/elsewhere`)).rejects.toThrow("HTTP 404");
  });

  it("closes a socket that sends binary data (1003) or more than 4096 bytes (1009)", async () => {
    const binary = await connect(`${first.url}/ws/v1/rooms/limits`);
    const closedBinary = once(binary.socket, "close");
    binary.socket.send(Buffer.from([1, 2, 3]));
    expect((await closedBinary)[0]).toBe(1003);
    const large = await connect(`${first.url}/ws/v1/rooms/limits`);
    const closedLarge = once(large.socket, "close");
    large.socket.send("x".repeat(4097));
    expect((await closedLarge)[0]).toBe(1009);
  });

  it("closes every socket with 1001 on shutdown and refuses new upgrades", async () => {
    const instance = await startInstance();
    const client = await connect(`${instance.url}/ws/v1/rooms/shutdown`);
    const closed = once(client.socket, "close");
    await instance.realtime.close();
    expect((await closed)[0]).toBe(1001);
    expect(instance.realtime.connections).toBe(0);
    await expect(connect(`${instance.url}/ws/v1/rooms/shutdown`)).rejects.toThrow("HTTP 503");
    await new Promise((resolve) => instance.server.close(resolve));
    await instance.broker.stop!();
    await instance.cache.stop!();
  });

  it("is ready while subscribed to Redis", async () => {
    await expect(first.broker.check()).resolves.toBeUndefined();
  });
});
