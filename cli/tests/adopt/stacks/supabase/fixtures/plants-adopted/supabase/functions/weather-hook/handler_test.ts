import { assertEquals } from "@std/assert";
import { handleWeather } from "./handler.ts";

const admin = () => {
  throw new Error("nothing is stored here");
};
const post = (body: unknown, key = "k") =>
  new Request("http://localhost/weather-hook", {
    method: "POST",
    headers: { "x-weather-key": key },
    body: JSON.stringify(body),
  });

Deno.test("only the weather service is heard, and drizzle is not stored", async () => {
  assertEquals((await handleWeather(post({}, "other"), { key: "k", admin })).status, 401);
  assertEquals((await handleWeather(post({ town: "Pune" }), { key: "k", admin })).status, 400);
  assertEquals(await (await handleWeather(post({ town: "Pune", rain: 0.1 }), { key: "k", admin })).json(), {
    stored: false,
  });
});
