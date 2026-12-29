import { ogSize, renderOg } from "@/lib/og";

export const alt = "Praxis starter prompts: copy a prompt, start building.";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return renderOg("praxis", {
    line1: "Copy a prompt,",
    line2: "start building.",
    meta: "Starter prompts for any coding agent",
    command: "npx praxiflow",
  });
}
