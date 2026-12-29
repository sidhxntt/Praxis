import { ogSize, renderOg } from "@/lib/og";
import templates from "@/lib/ui-templates.json";

export const alt = `Praxis UI templates: ${templates.length} landing pages, live before you pick.`;
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return renderOg("praxis", {
    line1: `${templates.length} landing pages,`,
    line2: "live before you pick.",
    meta: "Next.js, Vite, Vue, Astro and Angular",
    command: "npx praxiflow templates",
  });
}
