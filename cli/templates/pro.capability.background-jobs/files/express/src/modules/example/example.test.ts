import { describe, expect, it } from "vitest";
import { createLogger } from "../../platform/logger.js";
import { PermanentJobError } from "../../platform/queue.js";
import { exampleJobs } from "./index.js";

const context = { logger: createLogger({ level: "silent", service: "test" }) };

describe("job example.process", () => {
  it("processes a resource", async () => {
    await expect(exampleJobs.process({ resourceId: "r-1" }, context)).resolves.toBeUndefined();
  });

  it("refuses an invalid payload without retries, naming the field", async () => {
    await expect(exampleJobs.process({ id: "r-1" }, context)).rejects.toBeInstanceOf(PermanentJobError);
    await expect(exampleJobs.process({ resourceId: " " }, context)).rejects.toThrow("resourceId is required");
  });
});
