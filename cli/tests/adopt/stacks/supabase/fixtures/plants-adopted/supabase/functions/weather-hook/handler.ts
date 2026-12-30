import type { SupabaseClient } from "@supabase/supabase-js";
import { json } from "../_shared/cors.ts";

export interface WeatherDeps {
  /** What the weather service sends in x-weather-key. */
  key: string | undefined;
  admin: () => SupabaseClient;
}

export async function handleWeather(req: Request, { key, admin: connect }: WeatherDeps): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (req.headers.get("x-weather-key") !== key) return json({ error: "wrong_key" }, 401);

  const report = await req.json().catch(() => null);
  if (!report?.town || typeof report.rain !== "number") return json({ error: "town and rain are needed" }, 400);
  if (report.rain < 0.2) return json({ stored: false });

  const { data, error } = await connect().from("weather_reports").insert({ town: report.town, rain_mm: report.rain })
    .select("id").single();
  if (error) return json({ error: "not_stored" }, 500);
  return json({ stored: true, id: data.id }, 201);
}
