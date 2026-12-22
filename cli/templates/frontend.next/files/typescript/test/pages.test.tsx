import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ErrorPage from "../app/error";
import NotFound from "../app/not-found";

describe("error and not-found pages", () => {
  it("renders the not-found page with a way home", () => {
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain("This page does not exist");
    expect(html).toContain('href="/"');
  });

  it("renders the error page as an alert with a retry", () => {
    const html = renderToStaticMarkup(<ErrorPage error={Object.assign(new Error("boom"), { digest: "abc123" })} reset={() => {}} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Reference: abc123");
    expect(html).not.toContain("boom");
  });
});
