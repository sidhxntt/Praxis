// Supabase values for the browser bundle. Angular builds read no .env file, so
// set them here (or replace this file per configuration with
// `fileReplacements` in angular.json). Both values are public by design:
// the project URL and the publishable (anon) key. Never put a secret or
// service-role key here; src/lib/supabase.ts refuses one.
export const supabaseEnvironment = {
  url: "http://127.0.0.1:54321",
  publishableKey: "",
};
