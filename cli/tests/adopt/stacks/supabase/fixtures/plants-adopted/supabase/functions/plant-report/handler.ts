import type { SupabaseClient } from "@supabase/supabase-js";
import { corsHeaders, json } from "../_shared/cors.ts";
import { daysUntilDue } from "./due.ts";

export interface ReportDeps {
  /** Asks as the person who calls. */
  client: () => SupabaseClient;
  today: () => Date;
}

export async function handleReport(req: Request, { client: connect, today: now }: ReportDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  const client = connect();
  const { data: { user } } = await client.auth.getUser(authorization.replace("Bearer ", ""));
  if (!user) return json({ error: "sign_in_first" }, 401);

  const { data, error } = await client.from("plants").select("id, name, water_every_days, last_watered_on").eq(
    "owner_id",
    user.id,
  ).order("created_at");
  if (error) return json({ error: "report_failed" }, 500);

  const today = now();
  const plants = data.map((plant) => ({
    id: plant.id,
    name: plant.name,
    dueInDays: daysUntilDue(plant.last_watered_on, plant.water_every_days, today),
  }));
  return json({ plants, overdue: plants.filter((plant) => plant.dueInDays < 0).length });
}
