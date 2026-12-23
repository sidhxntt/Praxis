import { TestBed } from "@angular/core/testing";
import { AppErrorHandler } from "./error-handler";
import { NotFound } from "./not-found";

describe("error handler and not-found page", () => {
  it("renders the not-found page with a way home", async () => {
    await TestBed.configureTestingModule({ imports: [NotFound] }).compileComponents();
    const fixture = TestBed.createComponent(NotFound);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector("h1")?.textContent).toContain("This page does not exist");
    expect(element.querySelector("a")?.getAttribute("href")).toBe("/");
  });

  it("logs an uncaught error and replaces the page with a message", () => {
    TestBed.configureTestingModule({ providers: [AppErrorHandler] });
    const root = document.createElement("app-root");
    root.innerHTML = "<main>half drawn</main>";
    document.body.append(root);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      TestBed.inject(AppErrorHandler).handleError(new Error("boom"));
      expect(log).toHaveBeenCalled();
      expect(root.querySelector("[data-error-page]")?.getAttribute("role")).toBe("alert");
      expect(root.textContent).not.toContain("half drawn");
    } finally {
      log.mockRestore();
      root.remove();
    }
  });
});
