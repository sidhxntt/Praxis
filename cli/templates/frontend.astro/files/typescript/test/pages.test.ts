import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import NotFound from "../src/pages/404.astro";
import ErrorPage from "../src/pages/500.astro";

describe("error and not-found pages", () => {
  it("renders the not-found page with a way home", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(NotFound);
    expect(html).toContain("This page does not exist");
    expect(html).toContain('href="/"');
  });

  it("renders the error page as an alert", async () => {
    const container = await AstroContainer.create();
    expect(await container.renderToString(ErrorPage)).toContain('role="alert"');
  });
});
