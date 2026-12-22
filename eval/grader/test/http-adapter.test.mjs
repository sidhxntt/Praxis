import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseRawResponse, rawRequest } from "../src/lib/http.mjs";
import { fill, loadAdapter, validateAdapter } from "../src/adapter.mjs";
import { renderTable } from "../src/report.mjs";

function listen(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

test("raw responses parse status, headers and body", () => {
  assert.deepEqual(parseRawResponse("HTTP/1.1 413 Payload Too Large\r\nContent-Type: text/plain\r\n\r\nno"), { status: 413, headers: { "content-type": "text/plain" }, body: "no" });
  assert.equal(parseRawResponse("garbage"), null);
});

test("a slow request stays in flight across its chunks and runs the hook once", async () => {
  let received = "";
  const server = await listen((request, response) => {
    request.on("data", (chunk) => { received += chunk; });
    request.on("end", () => response.end("done"));
  });
  let hookCalls = 0;
  const result = await rawRequest({
    port: server.address().port, path: "/slow", body: "0123456789", chunks: 5, chunkDelayMs: 20,
    afterFirstChunk: async () => { hookCalls += 1; },
  });
  server.close();
  assert.equal(result.response.status, 200);
  assert.equal(result.bytesWritten, 10);
  assert.equal(received, "0123456789");
  assert.equal(hookCalls, 1);
});

test("an early 413 is captured even when the server stops reading", async () => {
  const server = await listen((request, response) => {
    response.writeHead(413, { Connection: "close" });
    response.end("too large");
    request.socket.destroySoon();
  });
  const result = await rawRequest({ port: server.address().port, path: "/big", body: "x".repeat(4 * 1024 * 1024), chunks: 64 });
  server.close();
  assert.equal(result.response?.status, 413);
});

test("adapter validation names each problem", () => {
  const problems = validateAdapter({ name: "Bad Name", app: {}, http: { live: "health" } });
  assert.ok(problems.some((problem) => problem.startsWith("name")));
  assert.ok(problems.some((problem) => problem.startsWith("app.port")));
  assert.ok(problems.some((problem) => problem.startsWith("http.live")));
  assert.ok(problems.some((problem) => problem.startsWith("http.post")));
});

test("the shipped adapters are valid", () => {
  const directory = join(dirname(fileURLToPath(import.meta.url)), "..", "adapters");
  const files = readdirSync(directory).filter((file) => file.endsWith(".json"));
  assert.ok(files.length >= 3);
  for (const file of files) assert.doesNotThrow(() => loadAdapter(join(directory, file)), file);
});

test("placeholders fill strings, arrays and objects", () => {
  assert.deepEqual(fill({ A: "{{x}}", B: ["{{y}}-1"], C: 3, D: "{{missing}}" }, { x: "1", y: "2" }), { A: "1", B: ["2-1"], C: 3, D: "{{missing}}" });
});

test("the report renders one column per arm", () => {
  const result = (name, status) => ({ arm: { adapter: name }, checks: [{ n: 1, id: "image", title: "Image", status, summary: "ok | fine" }] });
  const table = renderTable([result("a", "pass"), result("b", "fail")]);
  assert.match(table, /\| 1 \| Image \| pass: ok \\\| fine \| \*\*fail\*\*: ok \\\| fine \|/);
  assert.match(table, /1 pass, 0 fail, 0 n\/a \| 0 pass, 1 fail, 0 n\/a/);
});
