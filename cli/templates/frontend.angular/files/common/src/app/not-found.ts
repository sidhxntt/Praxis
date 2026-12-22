import { Component } from "@angular/core";

// Shown for any path other than the home page (src/main.ts picks it).
// Replace the check in main.ts with a `path: "**"` route when you add the router.
@Component({
  selector: "app-root",
  template: `
    <main class="grid min-h-screen place-items-center bg-background px-gutter text-foreground">
      <section class="max-w-xl text-center">
        <p class="mb-4 type-label-sm uppercase tracking-[0.24em] text-muted-foreground">404</p>
        <h1 class="type-headline-lg">This page does not exist</h1>
        <p class="mt-4 type-body-lg text-muted-foreground">The link may be old, or the address may have a typo.</p>
        <a class="mt-8 inline-block type-label-md underline underline-offset-4" href="/">Back to the home page</a>
      </section>
    </main>
  `,
})
export class NotFound {}
