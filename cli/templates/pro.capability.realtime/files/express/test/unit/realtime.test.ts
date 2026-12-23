import { describe, expect, it } from "vitest";
import { createRealtimeRouter, isOriginAllowed, roomOf, ROOM_NAME } from "../../src/http/realtime.js";
import { buildApp, readError, testConfig, withServer } from "../support/app.js";

describe("WEBSOCKET_ORIGINS", () => {
  it("reads host patterns in the Go format, and full origins as their host", () => {
    expect(testConfig({ WEBSOCKET_ORIGINS: "localhost:3000, https://App.Example.com/,*.example.org" }).realtime.origins).toEqual([
      "localhost:3000",
      "app.example.com",
      "*.example.org",
    ]);
    expect(testConfig().realtime.origins).toEqual([]);
  });

  it("refuses a value that is not a host pattern, and * in production", () => {
    expect(() => testConfig({ WEBSOCKET_ORIGINS: "not a host" })).toThrow(/WEBSOCKET_ORIGINS has "not a host"/);
    expect(() => testConfig({ NODE_ENV: "production", WEBSOCKET_ORIGINS: "*" })).toThrow(
      /WEBSOCKET_ORIGINS must list explicit hosts in production/,
    );
    expect(testConfig({ WEBSOCKET_ORIGINS: "*" }).realtime.origins).toEqual(["*"]);
  });
});

describe("the origin rule", () => {
  const patterns = ["localhost:3000", "*.example.com"];

  it("lets in the API's own host, a listed host and clients that send no Origin", () => {
    expect(isOriginAllowed("http://api.internal:4000", "api.internal:4000", [])).toBe(true);
    expect(isOriginAllowed("http://localhost:3000", "localhost:4000", patterns)).toBe(true);
    expect(isOriginAllowed("https://App.Example.com", "api:4000", patterns)).toBe(true);
    expect(isOriginAllowed(undefined, "api:4000", patterns)).toBe(true);
  });

  it("refuses any other origin, including look-alikes", () => {
    expect(isOriginAllowed("https://foreign.example", "localhost:4000", patterns)).toBe(false);
    expect(isOriginAllowed("http://localhost:3001", "localhost:4000", patterns)).toBe(false);
    expect(isOriginAllowed("https://example.com.evil.test", "localhost:4000", patterns)).toBe(false);
    expect(isOriginAllowed("null", "localhost:4000", patterns)).toBe(false);
  });
});

describe("room paths", () => {
  it("are /ws/v1/rooms/<room>, with rooms of 1 to 64 letters, digits, _ or -", () => {
    expect(roomOf("/ws/v1/rooms/lobby")).toBe("lobby");
    expect(roomOf("/ws/v1/rooms/")).toBe("");
    expect(roomOf("/ws/v1/rooms/a/b")).toBeUndefined();
    expect(roomOf("/api/v1/rooms/lobby")).toBeUndefined();
    expect(ROOM_NAME.test("probe-abc_123")).toBe(true);
    expect(ROOM_NAME.test("x".repeat(65))).toBe(false);
    expect(ROOM_NAME.test("has space")).toBe(false);
  });

  it("answer a plain GET with 426 Upgrade Required, or 400 for an invalid room, in the error envelope", async () => {
    const { app } = buildApp({ middleware: [createRealtimeRouter()] });
    await withServer(app, async (base) => {
      const plain = await fetch(`${base}/ws/v1/rooms/lobby`);
      expect(plain.status).toBe(426);
      expect(plain.headers.get("upgrade")).toBe("websocket");
      expect((await readError(plain)).code).toBe("upgrade_required");
      const invalid = await fetch(`${base}/ws/v1/rooms/${"x".repeat(65)}`);
      expect(invalid.status).toBe(400);
      expect((await readError(invalid)).code).toBe("invalid_room");
    });
  });
});
