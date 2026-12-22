import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { publicEnv } from "./public-env.mjs";

export default defineConfig({
  // publicEnv() stops `vite build` when a public setting from .env.example is missing.
  plugins: [publicEnv(), react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
