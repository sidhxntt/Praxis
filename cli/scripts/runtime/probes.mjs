// The capability probes are now language-neutral specs: one JSON file per
// capability in capabilities/specs, run by capabilities/runner.mjs (spec
// section 7.2). This module keeps the names the harness and its tests used
// before, as a thin adapter over the specs.

import { SPECS } from "./capabilities/runner.mjs";

export { MARKER, probeOutput } from "./capabilities/protocol.mjs";
export { openSocket } from "./capabilities/runner.mjs";
export { GO_PROGRAMS } from "./capabilities/stacks/gin.mjs";
export { DJANGO_PROGRAMS } from "./capabilities/stacks/django.mjs";

/** Capabilities whose spec runs against the started project on the host, in run order. */
export const PROBED_CAPABILITIES = SPECS.filter((spec) => spec.context === "host").map((spec) => spec.capability);

/** Services a pull-request machine runs for the probes; Kafka and Elasticsearch wait for the all-capability targets. */
const CORE_SERVICES = new Set(["postgres", "redis", "smtp", "s3", "sentry"]);

/** The host specs a CI pull request exercises: every one that needs no Kafka or Elasticsearch. */
export const CORE_PROBE_CAPABILITIES = SPECS
  .filter((spec) => spec.context === "host" && spec.services.every((service) => CORE_SERVICES.has(service)))
  .map((spec) => spec.capability);

/** The capabilities with a compose spec (run against the project's own Compose stack). */
export const COMPOSE_PROBE_CAPABILITIES = SPECS.filter((spec) => spec.context === "compose").map((spec) => spec.capability);

/** The host specs that apply to a generated Pro project, in run order. */
export function probesFor(config) {
  if (config.projectType !== "pro-backend") return [];
  const resolved = new Set(config.pro.resolvedCapabilities);
  return PROBED_CAPABILITIES.filter((capability) => resolved.has(capability));
}
