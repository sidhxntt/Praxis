import { assertEquals } from "@std/assert";
import { daysUntilDue } from "./due.ts";

Deno.test("a plant is due after its days", () => {
  assertEquals(daysUntilDue("2025-01-01", 7, new Date("2025-01-05T00:00:00Z")), 3);
  assertEquals(daysUntilDue(null, 7, new Date()), -1);
});
