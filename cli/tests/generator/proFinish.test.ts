import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const templates = path.resolve(__dirname, "../../templates");
const read = (file: string) => readFileSync(path.join(templates, file), "utf8");

describe("Pro follow-up regressions", () => {
  it("builds the Go OpenTelemetry service resource without a pinned schema URL", () => {
    const source = read("pro.capability.opentelemetry/files/gin/internal/platform/telemetry/telemetry.go");
    // resource.Default() carries the SDK's schema; a resource pinned to another semconv
    // schema makes resource.Merge fail and the API exit at startup.
    expect(source).toContain("resource.NewSchemaless(semconv.ServiceName(t.cfg.ServiceName))");
    expect(source).not.toContain("resource.NewWithAttributes(semconv.SchemaURL");
  });

  it("declares no unused AWS Terraform variables", () => {
    const variables = read("infra.terraform.aws/files/common/infra/terraform/variables.tf");
    expect(variables).not.toContain('variable "domain_name"');
  });

  it("checks the error from closing the Go healthcheck response body", () => {
    const main = read("server.gin/files/common/cmd/api/main.go");
    expect(main).toContain("_ = response.Body.Close()");
    expect(main).not.toMatch(/^\s*response\.Body\.Close\(\)\s*$/m);
  });
});
