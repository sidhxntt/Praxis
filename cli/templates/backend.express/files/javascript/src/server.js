import "dotenv/config";
import cors from "cors";
import express from "express";
import { readList, readPort } from "./lib/env.js";
import { createShutdown } from "./lib/shutdown.js";

// @praxis:imports

export const app = express();
const port = readPort(process.env.PORT);
// Browser origins allowed to call this API (for example the frontend dev server).
// An empty CORS_ORIGIN sends no CORS headers, so only same-origin callers work.
const allowedOrigins = readList(process.env.CORS_ORIGIN);
const shutdownTasks = [];
let server;

const shutdown = createShutdown(shutdownTasks, () => new Promise((resolve, reject) => {
  if (!server?.listening) {
    resolve();
    return;
  }
  server.close((error) => error ? reject(error) : resolve());
}));

// Registered before module middleware so health checks never depend on auth or services.
app.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : false }));
app.use(express.json());

// @praxis:middleware

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(500).json({ error: "Internal server error" });
});

async function handleShutdown(signal) {
  console.log(`${signal} received; shutting down`);
  try {
    await shutdown();
  } catch (error) {
    console.error("Shutdown failed", error);
    process.exitCode = 1;
  }
}

async function start() {
  // @praxis:startup

  await new Promise((resolve, reject) => {
    server = app.listen(port, (error) => {
      if (error) {
        reject(error);
        return;
      }
      const address = server?.address();
      const actualPort = typeof address === "object" && address ? address.port : port;
      console.log(`Server listening on http://localhost:${actualPort}`);
      resolve();
    });
  });

  process.once("SIGINT", () => void handleShutdown("SIGINT"));
  process.once("SIGTERM", () => void handleShutdown("SIGTERM"));
}

// The smoke test sets START_SERVER=false to import `app` without listening or connecting to services.
const startup = process.env.START_SERVER === "false" ? Promise.resolve() : start();

startup.catch(async (error) => {
  console.error("Failed to start the server", error);
  try {
    await shutdown();
  } catch (shutdownError) {
    console.error("Startup cleanup failed", shutdownError);
  }
  process.exitCode = 1;
});
