/// <reference types="vite/client" />
// Convex for Vue, on the official framework-agnostic client (convex/browser):
// a WebSocket client whose queries are live. VITE_CONVEX_URL is the deployment
// URL (`npx convex dev` prints it and writes it to .env.local as CONVEX_URL).
import { ConvexClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { onScopeDispose, shallowRef, type Ref } from "vue";

export function requireConvexUrl(value: string | undefined, name = "VITE_CONVEX_URL"): string {
  if (!value) {
    throw new Error(`${name} is not set. Add the Convex deployment URL to .env.local (see .env.example).`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

let client: ConvexClient | undefined;

/** The app's one Convex client, created on first use. */
export function convexClient(): ConvexClient {
  client ??= new ConvexClient(requireConvexUrl(import.meta.env.VITE_CONVEX_URL));
  return client;
}

/**
 * A live query for a component or composable: `data` updates whenever the
 * result changes, and the subscription ends with the calling scope.
 */
export function useConvexQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args: FunctionArgs<Query>,
): { data: Ref<FunctionReturnType<Query> | undefined>; error: Ref<Error | undefined> } {
  const data = shallowRef<FunctionReturnType<Query> | undefined>(undefined);
  const error = shallowRef<Error | undefined>(undefined);
  const unsubscribe = convexClient().onUpdate(
    query,
    args,
    (result) => {
      data.value = result;
      error.value = undefined;
    },
    (failure) => {
      error.value = failure;
    },
  );
  onScopeDispose(() => unsubscribe());
  return { data, error };
}
