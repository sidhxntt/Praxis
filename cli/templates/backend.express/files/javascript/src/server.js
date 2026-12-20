import "dotenv/config";
import express from "express";
import { createShutdown } from "./lib/shutdown.js";

// @praxis:imports

export const app = express();
const port = Number(process.env.PORT ?? 3000);
const shutdownTasks = [];
let server;

const shutdown = createShutdown(shutdownTasks, () => new Promise((resolve, reject) => {
  if (!server) {
    resolve();
    return;
  }
  server.close((error) => error ? reject(error) : resolve());
}));

// Registered before module middleware so health checks never depend on auth or services.
app.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use(express.json());

// @praxis:middleware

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

  server = app.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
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
