import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ErrorBoundary } from "../src/ErrorBoundary";
import NotFound from "../src/NotFound";

describe("error boundary and not-found page", () => {
  it("renders the not-found page with a way home", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("This page does not exist");
    expect(html).toContain('href="/"');
  });

  it("renders its children until something fails", () => {
    expect(renderToStaticMarkup(<ErrorBoundary><p>fine</p></ErrorBoundary>)).toBe("<p>fine</p>");
    expect(ErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
  });
});
