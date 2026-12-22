import { clerkMiddleware } from "@clerk/nextjs/server";

// Next.js 16 runs proxy.js (formerly middleware.js) before each request.
// clerkMiddleware reads the Clerk session so auth() and <Show> work on the
// server. It decides nothing: protect each page, Route Handler and Server
// Function where it runs, with `await auth.protect()` from @clerk/nextjs/server.
export default clerkMiddleware();

export const config = {
  matcher: [
    // Every route except Next.js internals and static files.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // API routes always.
    "/(api|trpc)(.*)",
  ],
};
