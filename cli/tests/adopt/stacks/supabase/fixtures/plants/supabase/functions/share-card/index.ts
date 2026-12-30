import { createClient } from "@supabase/supabase-js";
import { cardPage, plantIdFrom } from "./page.ts";

const html = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" } });

Deno.serve(async (req) => {
  const id = plantIdFrom(new URL(req.url).pathname);
  if (!id) return html(cardPage(null, "#"), 404);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data: plant } = await admin.from("plants").select("name, water_every_days").eq("id", id).maybeSingle();
  if (!plant) return html(cardPage(null, "#"), 404);

  const base = Deno.env.get("CARD_BASE_URL") ?? "https://plants.example.com";
  return html(cardPage(plant, `${base}/plants/${id}`));
});
