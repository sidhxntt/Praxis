import { readFile } from "node:fs/promises";
import http from "node:http";

const page = await readFile(new URL("./index.html", import.meta.url));
http.createServer((_request, response) => response.end(page)).listen(Number(process.env.PORT ?? 3000));
