import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import Home from "../src/pages/index.astro";

describe("home page", () => {
  it("renders to HTML", async () => {
    const container = await AstroContainer.create();
    expect(await container.renderToString(Home)).toContain("<main");
  });
});
