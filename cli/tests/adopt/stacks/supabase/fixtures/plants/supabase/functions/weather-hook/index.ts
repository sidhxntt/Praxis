import { createClient } from "@supabase/supabase-js";
import { json } from "../_shared/cors.ts";

const env = Deno.env;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (req.headers.get("x-weather-key") !== env.get("WEATHER_HOOK_KEY")) return json({ error: "wrong_key" }, 401);

  const report = await req.json().catch(() => null);
  if (!report?.town || typeof report.rain !== "number") return json({ error: "town and rain are needed" }, 400);
  if (report.rain < 0.2) return json({ stored: false });

  const admin = createClient(env.get("SUPABASE_URL")!, env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.from("weather_reports").insert({ town: report.town, rain_mm: report.rain }).select("id").single();
  if (error) return json({ error: "not_stored" }, 500);
  return json({ stored: true, id: data.id }, 201);
});
