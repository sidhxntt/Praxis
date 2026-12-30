import type { SupabaseClient } from "@supabase/supabase-js";
import { cardPage, plantIdFrom } from "./page.ts";

export interface CardDeps {
  /** Where the link on a card leads. */
  base: string;
  admin: () => SupabaseClient;
}

const html = (body: string, status = 200) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60" },
  });

export async function handleCard(req: Request, { base, admin }: CardDeps): Promise<Response> {
  const id = plantIdFrom(new URL(req.url).pathname);
  if (!id) return html(cardPage(null, "#"), 404);

  const { data: plant } = await admin().from("plants").select("name, water_every_days").eq("id", id).maybeSingle();
  if (!plant) return html(cardPage(null, "#"), 404);

  return html(cardPage(plant, `${base}/plants/${id}`));
}
