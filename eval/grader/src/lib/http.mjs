// HTTP helpers. Simple requests use fetch; the slow and oversized requests use a
// raw socket so the grader controls exactly when each byte of the body is sent.

import net from "node:net";
import { sleep } from "./exec.mjs";

/** GET with a timeout; never throws. */
export async function get(url, { timeoutMs = 5000, headers = {} } = {}) {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs), redirect: "manual" });
    const body = await response.text();
    return { ok: true, status: response.status, headers: Object.fromEntries(response.headers), body };
  } catch (error) {
    return { ok: false, error: error?.cause?.code ?? error?.name ?? String(error) };
  }
}

/** POST a JSON value with fetch; never throws. */
export async function postJson(url, value, { timeoutMs = 15_000 } = {}) {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { ok: true, status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() };
  } catch (error) {
    return { ok: false, error: error?.cause?.code ?? error?.name ?? String(error) };
  }
}

/** Parses the status line and headers of a raw HTTP/1.1 response. */
export function parseRawResponse(raw) {
  const headerEnd = raw.indexOf("\r\n\r\n");
  const head = headerEnd === -1 ? raw : raw.slice(0, headerEnd);
  const [statusLine, ...headerLines] = head.split("\r\n");
  const match = /^HTTP\/\d(?:\.\d)? (\d{3})/.exec(statusLine ?? "");
  if (!match) return null;
  const headers = {};
  for (const line of headerLines) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
  }
  return { status: Number(match[1]), headers, body: headerEnd === -1 ? "" : raw.slice(headerEnd + 4) };
}

/**
 * Sends a request over a raw socket with the body split into chunks.
 * `afterFirstChunk` runs once the first chunk is written (the SIGTERM probe uses it).
 * Returns the parsed response (or null), the socket outcome and timings.
 */
export function rawRequest({ host = "127.0.0.1", port, method = "POST", path, headers = {}, body, chunks = 1, chunkDelayMs = 0, afterFirstChunk, timeoutMs = 60_000 }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = net.connect({ host, port });
    const received = [];
    let writeError = null;
    let finished = false;
    let bytesWritten = 0;
    const done = (socketError) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      socket.destroy();
      const raw = Buffer.concat(received).toString("latin1");
      resolve({
        response: parseRawResponse(raw),
        rawLength: raw.length,
        socketError: socketError ?? null,
        writeError,
        bytesWritten,
        durationMs: Date.now() - started,
      });
    };
    const timer = setTimeout(() => done("timeout"), timeoutMs);
    socket.on("data", (data) => received.push(data));
    socket.on("end", () => done(null));
    socket.on("close", () => done(null));
    socket.on("error", (error) => {
      // A server may answer (413) and close while the body is still being sent: keep what arrived.
      if (received.length > 0) done(null);
      else done(error.code ?? String(error));
    });
    socket.on("connect", async () => {
      const payload = Buffer.from(body ?? "");
      const lines = [`${method} ${path} HTTP/1.1`, `Host: ${host}:${port}`, "Connection: close", `Content-Length: ${payload.length}`];
      for (const [name, value] of Object.entries(headers)) lines.push(`${name}: ${value}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
      // A server may answer from the headers alone (Content-Length over its limit).
      await sleep(50);
      const size = Math.ceil(payload.length / Math.max(chunks, 1)) || payload.length;
      for (let index = 0; index < chunks && !finished; index += 1) {
        // Stop sending once the server has answered: writing on would only reset the connection.
        if (received.length > 0 && !afterFirstChunk) break;
        const part = payload.subarray(index * size, (index + 1) * size);
        if (part.length === 0) break;
        const ok = await new Promise((resolveWrite) => {
          socket.write(part, (error) => {
            if (error) writeError = error.code ?? String(error);
            resolveWrite(!error);
          });
        });
        if (!ok) break;
        bytesWritten += part.length;
        if (index === 0 && afterFirstChunk) await afterFirstChunk();
        if (chunkDelayMs > 0 && index < chunks - 1) await sleep(chunkDelayMs);
        else await sleep(1);
      }
    });
  });
}
