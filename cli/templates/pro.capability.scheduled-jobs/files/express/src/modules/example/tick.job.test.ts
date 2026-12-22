import { describe, expect, it } from "vitest";
import { createLogger } from "../../platform/logger.js";
import { exampleJobs } from "./index.js";

describe("job example.tick (every five minutes)", () => {
  it("runs with an empty payload and a context", async () => {
    await expect(exampleJobs.tick({}, { logger: createLogger({ level: "silent", service: "test" }) })).resolves.toBeUndefined();
  });
});
