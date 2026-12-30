/*
 * The stacks praxiflow adopt can bring onto the architecture: one line each,
 * under its own heading, so that branches which add one do not touch the same
 * lines. registry.ts reads this list; nothing else is to be exported here.
 */

// Express, a backend on its own
export { express } from "./express/entry";

// Express with a frontend: ./express-web
export { expressWeb } from "./express-web/entry";

// Django
export { django } from "./django/entry";

// Gin
export { gin } from "./gin/entry";

// Convex: ./convex
export { convex } from "./convex/entry";

// Supabase, a backend on its own
export { supabase } from "./supabase/entry";
