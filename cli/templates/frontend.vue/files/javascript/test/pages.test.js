import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { describe, expect, it } from "vitest";
import ErrorBoundary from "../src/ErrorBoundary.vue";
import NotFound from "../src/NotFound.vue";

describe("error boundary and not-found page", () => {
  it("renders the not-found page with a way home", async () => {
    const html = await renderToString(createSSRApp(NotFound));
    expect(html).toContain("This page does not exist");
    expect(html).toContain('href="/"');
  });

  it("renders its children until something fails", async () => {
    const page = defineComponent({ render: () => h("p", "fine") });
    const html = await renderToString(createSSRApp({ render: () => h(ErrorBoundary, null, { default: () => h(page) }) }));
    expect(html).toContain("<p>fine</p>");
    expect(html).not.toContain('role="alert"');
  });
});
