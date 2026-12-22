import { DOCUMENT } from "@angular/common";
import { ErrorHandler, Injectable, inject } from "@angular/core";

// Angular's error boundary: every uncaught error reaches this handler. It
// logs the error and replaces the page with a message, so a failure never
// leaves a half-drawn screen. Reloading starts the app again.
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly document = inject(DOCUMENT);

  handleError(error: unknown): void {
    // Report it here (Sentry, your logging endpoint).
    console.error(error);
    const root = this.document.querySelector("app-root");
    if (!root || root.querySelector("[data-error-page]")) return;

    const page = this.document.createElement("main");
    page.setAttribute("data-error-page", "");
    page.setAttribute("role", "alert");
    page.className = "grid min-h-screen place-items-center bg-background px-gutter text-foreground";
    const section = this.document.createElement("section");
    section.className = "max-w-xl text-center";
    const heading = this.document.createElement("h1");
    heading.className = "type-headline-lg";
    heading.textContent = "Something went wrong";
    const text = this.document.createElement("p");
    text.className = "mt-4 type-body-lg text-muted-foreground";
    text.textContent = "The page could not be shown. Reload it, or come back later.";
    const reload = this.document.createElement("button");
    reload.type = "button";
    reload.className = "mt-8 type-label-md underline underline-offset-4";
    reload.textContent = "Reload";
    reload.addEventListener("click", () => this.document.location.reload());
    section.append(heading, text, reload);
    page.append(section);
    root.replaceChildren(page);
  }
}
