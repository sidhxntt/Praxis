import { assertEquals, assertStringIncludes } from "@std/assert";
import { cardPage, plantIdFrom } from "./page.ts";

Deno.test("the id is the end of the path", () => {
  assertEquals(
    plantIdFrom("/share-card/00000000-0000-4000-8000-000000000000"),
    "00000000-0000-4000-8000-000000000000",
  );
  assertEquals(plantIdFrom("/share-card"), undefined);
});

Deno.test("a name cannot bring markup", () => {
  assertStringIncludes(cardPage({ name: "<b>", water_every_days: 3 }, "#"), "&lt;b>");
});
