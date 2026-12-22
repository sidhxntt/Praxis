import type { CacheClient } from "./cache.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * The realtime broker (the realtime capability): Redis pub/sub, so a message
 * sent to a room on one API instance reaches that room's sockets on every
 * instance. It publishes on the shared Redis client and subscribes on a
 * dedicated connection (Redis reserves a subscribing connection for pub/sub).
 * Channels are "room.<room>", as on the Go stack, so both can share Redis.
 *
 * src/http/realtime.ts carries the WebSocket side; nothing else subscribes.
 */

export type RoomListener = (message: string) => void;

export interface RealtimeBroker extends LifecycleComponent {
  /** Resolves while the subscribing connection is up; the readiness probe calls it. */
  check(): Promise<void>;
  publish(room: string, message: string): Promise<void>;
  /** Calls `listener` for every message published to the room until the returned function runs. */
  subscribe(room: string, listener: RoomListener): Promise<() => Promise<void>>;
}

export const roomChannel = (room: string) => `room.${room}`;

export function createRealtimeBroker(client: CacheClient, logger: Logger): RealtimeBroker {
  const subscriber = client.duplicate();
  let started = false;
  subscriber.on("error", (error: unknown) => {
    if (started) logger.warn({ err: error }, "realtime subscriber connection error");
  });

  return {
    name: "realtime",
    async check() {
      if (!subscriber.isReady) throw new Error("the realtime subscriber is not connected to Redis");
    },
    async start() {
      await subscriber.connect();
      started = true;
    },
    async stop() {
      started = false;
      if (subscriber.isOpen) await subscriber.close();
    },
    async publish(room, message) {
      await client.publish(roomChannel(room), message);
    },
    async subscribe(room, listener) {
      const channel = roomChannel(room);
      // node-redis keeps one Redis subscription per channel and fans out to every listener.
      await subscriber.subscribe(channel, listener);
      let subscribed = true;
      return async () => {
        if (!subscribed) return;
        subscribed = false;
        if (subscriber.isOpen) await subscriber.unsubscribe(channel, listener);
      };
    },
  };
}
