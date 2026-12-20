import { readFileSync } from "node:fs";
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.js";

// Tests must not need real secrets: each key listed in .env.example gets a
// placeholder value unless the environment already provides one.
function placeholderEnv() {
  let example;
  try {
    example = readFileSync(new URL("./.env.example", import.meta.url), "utf8");
  } catch {
    return {};
  }
  const env = {};
  for (const line of example.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || process.env[match[1]]) continue;
    env[match[1]] = match[2] || (match[1].endsWith("_URL") ? "http://localhost" : "test");
  }
  return env;
}

export default mergeConfig(viteConfig, defineConfig({
  test: {
    environment: "node",
    env: placeholderEnv(),
  },
}));
