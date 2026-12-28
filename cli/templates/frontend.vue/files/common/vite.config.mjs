import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { publicEnv } from "./public-env.mjs";
import { seo } from "./seo.mjs";

export default defineConfig({
  // publicEnv() stops `vite build` when a public setting from .env.example is missing.
  plugins: [publicEnv(), seo(), vue(), tailwindcss()],
});
