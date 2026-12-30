import net from "node:net";
import { expect, it } from "vitest";
import { withRecorder } from "../../src/adopt/sandbox";

/* The address the behaviour tests ask, between them and the application. */

it("passes on an answer whose headers end with a bare line break, as gunicorn's own error page does on Python 3.14", async () => {
  const page = "<h1>Internal Server Error</h1>";
  const server = net.createServer((socket) => {
    socket.on("error", () => undefined);
    socket.once("data", () => socket.end(`HTTP/1.1 500 Internal Server Error\r\nConnection: close\r\nContent-Type: text/html\r\nContent-Length: ${page.length}\r\n\n${page}`));
  });
  await new Promise<void>((resolve) => { server.listen(0, "localhost", resolve); });
  try {
    await withRecorder((server.address() as net.AddressInfo).port, async (address, seen) => {
      const answer = await fetch(`${address}/broken`);
      expect([answer.status, await answer.text()]).toEqual([500, page]);
      expect(seen).toMatchObject([{ path: "/broken", status: 500, body: Buffer.from(page) }]);
    });
  } finally {
    await new Promise((resolve) => { server.close(resolve); });
  }
});
