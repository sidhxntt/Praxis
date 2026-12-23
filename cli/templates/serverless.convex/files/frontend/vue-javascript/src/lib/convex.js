// Convex for Vue, on the official framework-agnostic client (convex/browser):
// a WebSocket client whose queries are live. VITE_CONVEX_URL is the deployment
// URL (`npx convex dev` prints it and writes it to .env.local as CONVEX_URL).
import { ConvexClient } from "convex/browser";
import { onScopeDispose, shallowRef } from "vue";

export function requireConvexUrl(value, name = "VITE_CONVEX_URL") {
  if (!value) {
    throw new Error(`${name} is not set. Add the Convex deployment URL to .env.local (see .env.example).`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(value)) {
    throw new Error(`${name} must be an http(s) URL, such as https://<deployment>.convex.cloud.`);
  }
  return value.replace(/\/+$/, "");
}

let client;

/** The app's one Convex client, created on first use. */
export function convexClient() {
  client ??= new ConvexClient(requireConvexUrl(import.meta.env.VITE_CONVEX_URL));
  return client;
}

/**
 * A live query for a component or composable: `data` updates whenever the
 * result changes, and the subscription ends with the calling scope.
 */
export function useConvexQuery(query, args) {
  const data = shallowRef(undefined);
  const error = shallowRef(undefined);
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
