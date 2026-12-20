import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";

// Import the app without listening or connecting to services (see src/server.ts).
process.env.START_SERVER = "false";
const { app } = await import("../src/server.js");

describe("GET /health", () => {
  it("responds with ok", async () => {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const { port } = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: "ok" });
    } finally {
      server.close();
    }
  });
});
