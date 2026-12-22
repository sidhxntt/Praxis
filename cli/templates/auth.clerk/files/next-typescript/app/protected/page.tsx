import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";

// <Show> reads the session on the server (proxy.ts runs clerkMiddleware), so it
// sits inside <Suspense>: the rest of the page can still be prerendered.
export default function ProtectedPage() {
  return (
    <main className="p-8">
      <Suspense>
        <Show when="signed-in" fallback={<SignInButton />}>
          <UserButton />
          <h1>Protected content</h1>
        </Show>
      </Suspense>
    </main>
  );
}
