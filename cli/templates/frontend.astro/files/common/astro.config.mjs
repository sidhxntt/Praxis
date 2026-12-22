import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import { publicEnv } from "./public-env.mjs";

export default defineConfig({
  // publicEnv() stops `astro build` when a public setting from .env.example is missing.
  vite: { plugins: [publicEnv(), tailwindcss()] },
});
