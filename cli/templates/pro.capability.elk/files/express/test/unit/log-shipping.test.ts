import { describe, expect, it } from "vitest";
import { buildApp, captureLogger, route, withServer } from "../support/app.js";

/**
 * What Filebeat and Logstash rely on (ops/elk): the API writes one JSON object
 * per line to standard output, so Docker's json-file log holds one event per
 * line and Logstash's json filter turns each into fields: level as a label,
 * an ISO time, the service and, for request logs, the request ID.
 */
describe("log lines for the ELK pipeline", () => {
  it("are single-line JSON objects with the fields Kibana searches on, even for errors with stacks", async () => {
    const { logger, lines } = captureLogger();
    const failing = route("GET", "/api/v1/_test/fail", () => {
      throw new Error("first line\nsecond line");
    });
    await withServer(buildApp({ logger, middleware: [failing] }).app, async (url) => {
      expect((await fetch(`${url}/api/v1/_test/fail`)).status).toBe(500);
      expect((await fetch(`${url}/api/v1/_test/elk-probe`)).status).toBe(404);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const logged = lines();
    expect(logged.length).toBeGreaterThanOrEqual(3);
    for (const line of logged) {
      expect(line).toMatchObject({
        level: expect.stringMatching(/^(trace|debug|info|warn|error|fatal)$/),
        service: "test",
        msg: expect.any(String),
      });
      expect(Date.parse(String(line.time))).not.toBeNaN();
    }
    const failure = logged.find((line) => line.msg === "request failed");
    expect(failure).toMatchObject({ level: "error", requestId: expect.any(String), err: { message: "first line\nsecond line" } });
    expect(logged.find((line) => line.path === "/api/v1/_test/elk-probe")).toMatchObject({
      msg: "request completed",
      status: 404,
      requestId: expect.any(String),
    });
  });
});
