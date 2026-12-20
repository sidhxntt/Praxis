import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import App from "../src/App.vue";

describe("App", () => {
  it("renders to HTML", async () => {
    expect(await renderToString(createSSRApp(App))).toMatch(/^<[a-z]/);
  });
});
