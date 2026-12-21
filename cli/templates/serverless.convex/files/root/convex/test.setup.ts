/// <reference types="vite/client" />
// The function modules convex-test loads, passed explicitly so tests work
// under every package manager's node_modules layout. Like Convex itself, it
// skips files whose name has more than one dot (tests, *.d.ts, *.config.ts);
// the same rule keeps Convex from deploying this file.
const everything = import.meta.glob("./**/*.*s");

export const modules = Object.fromEntries(
  Object.entries(everything).filter(([path]) => (path.split("/").pop()!.match(/\./g) ?? []).length === 1),
);
