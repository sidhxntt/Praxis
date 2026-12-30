import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import { LONGEST_LOAN } from "../convex/_shared/lending";

/** The lines of the page: "Drill, 3.50 a day, for up to 30 days". */
export async function lines(url: string): Promise<string[]> {
  const tools = await new ConvexHttpClient(url).query(api.tools.catalogue, {});
  return tools.map((tool) => `${tool.name}, ${(tool.dailyFee / 100).toFixed(2)} a day, for up to ${LONGEST_LOAN} days`);
}
