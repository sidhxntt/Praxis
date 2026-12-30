/*
 * What the stacks that serve HTTP routes share: a route, and which one a
 * request belongs to. Every stack writes its routes the way Express does,
 * "/orders/:id" and "/files/*path", whatever its framework calls them.
 */

export interface AppRoute {
  method: string;
  path: string;
  /** Where it was found: "src/routes/users.ts:12". */
  source: string;
}

/** The source with its // and block comments blanked, so commented-out code is not read. Strings and line numbers are kept. */
export function withoutComments(source: string): string {
  return source.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (found) =>
    found.startsWith("/") ? found.replace(/[^\n]/g, " ") : found);
}

export const lineAt = (text: string, index: number): number => text.slice(0, index).split("\n").length;

/** An Express 5 path as a pattern for a request's path. */
export function routePattern(route: string): RegExp {
  return new RegExp(`^${pathPattern(route.replace(/(.)\/$/, "$1"))}/?$`);
}

function pathPattern(route: string): string {
  const escape = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return route
    .split(/(\{[^{}]*\}|\/?[*:][A-Za-z_]\w*|\*)/)
    .map((part) => {
      if (part.startsWith("{") && part.endsWith("}")) return `(?:${pathPattern(part.slice(1, -1))})?`;
      const wildcard = /^(\/?)([*:])/.exec(part);
      if (!wildcard) return escape(part);
      return `${wildcard[1]}${wildcard[2] === ":" ? "[^/]+" : ".+"}`;
    })
    .join("");
}

/** The listed route a request belongs to: the one with the fewest parameters that matches. */
export function routeOf<T extends { method: string; path: string }>(routes: readonly T[], method: string, pathname: string): T | undefined {
  return routes
    .filter((route) => (route.method === "ALL" || route.method === method || (method === "HEAD" && route.method === "GET")) && routePattern(route.path).test(pathname))
    .sort((left, right) => (left.path.match(/[:*]/g)?.length ?? 0) - (right.path.match(/[:*]/g)?.length ?? 0))[0];
}
