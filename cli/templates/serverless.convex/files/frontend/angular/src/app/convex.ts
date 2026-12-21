// Convex for Angular, on the official framework-agnostic client
// (convex/browser): a WebSocket client whose queries are live, exposed as
// signals. Angular has no .env loading: set CONVEX_URL to the deployment URL
// (`npx convex dev` prints it and writes it to .env.local as CONVEX_URL), or
// move it into an environment file. A malformed value stops the app at
// startup with the setting's name.
import { DestroyRef, Injectable, inject, signal, type Signal } from "@angular/core";
import { ConvexClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";

export const CONVEX_URL = "http://127.0.0.1:3210";

export function requireConvexUrl(value: string | undefined, name = "CONVEX_URL"): string {
  if (!value) {
    throw new Error(`${name} is not set. Set it in src/app/convex.ts to the Convex deployment URL.`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

@Injectable({ providedIn: "root" })
export class ConvexService {
  readonly client = new ConvexClient(requireConvexUrl(CONVEX_URL));

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.client.close());
  }

  /**
   * A live query as a signal. Call it in an injection context (a component
   * field or constructor); the subscription ends with that context.
   */
  watch<Query extends FunctionReference<"query">>(
    query: Query,
    args: FunctionArgs<Query>,
  ): Signal<FunctionReturnType<Query> | undefined> {
    const value = signal<FunctionReturnType<Query> | undefined>(undefined);
    const unsubscribe = this.client.onUpdate(query, args, (result) => value.set(result));
    inject(DestroyRef).onDestroy(() => unsubscribe());
    return value.asReadonly();
  }
}
