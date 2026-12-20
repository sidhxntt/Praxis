export const proStacks = ["python-django", "go-gin"] as const;
export type ProStack = (typeof proStacks)[number];

export const cloudProviders = ["aws", "azure", "gcp"] as const;
export type CloudProvider = (typeof cloudProviders)[number];

export const proCapabilities = [
  "jwt-auth",
  "social-auth",
  "fine-grained-auth",
  "redis-cache",
  "background-jobs",
  "scheduled-jobs",
  "email-tasks",
  "object-storage",
  "search",
  "realtime",
  "kafka",
  "feature-flags",
  "seed-data",
  "sentry",
  "prometheus",
  "opentelemetry",
  "elk",
  "synthetic-monitoring",
  "load-testing",
  "compliance-audit",
  "nginx",
  "kubernetes",
  "terraform",
  "autoscaling",
  "high-availability",
  "edge-protection",
  "database-resilience",
  "disaster-recovery",
  "cloud-secrets",
] as const;

export type ProCapability = (typeof proCapabilities)[number];

export interface ProConfig {
  stack: ProStack;
  requestedCapabilities: ProCapability[];
  resolvedCapabilities: ProCapability[];
  cloud?: CloudProvider;
}

/**
 * Capabilities pre-ticked in the interactive builder. The Kubernetes reliability entries are
 * offered, and pre-ticked, only after Kubernetes is chosen, so accepting the defaults never
 * selects a capability that would write nothing.
 */
export const recommendedProCapabilities: ProCapability[] = [
  "redis-cache",
  "background-jobs",
  "sentry",
  "prometheus",
  "opentelemetry",
  "nginx",
  "autoscaling",
  "high-availability",
  "cloud-secrets",
];

/**
 * Every capability must change the generated project. Capabilities realised in the Kubernetes
 * manifests imply Kubernetes; capabilities realised as managed cloud infrastructure imply
 * Terraform. Terraform provisions the cluster and ships the edge and database baseline.
 */
export const PRO_CAPABILITY_IMPLICATIONS: Readonly<Partial<Record<ProCapability, readonly ProCapability[]>>> = {
  autoscaling: ["kubernetes"],
  "high-availability": ["kubernetes"],
  "cloud-secrets": ["kubernetes"],
  "edge-protection": ["terraform"],
  "database-resilience": ["terraform"],
  "disaster-recovery": ["terraform"],
  "fine-grained-auth": ["jwt-auth"],
  "background-jobs": ["redis-cache"],
  "scheduled-jobs": ["background-jobs"],
  "email-tasks": ["background-jobs"],
  realtime: ["redis-cache"],
  "synthetic-monitoring": ["prometheus"],
  terraform: [
    "kubernetes",
    "autoscaling",
    "high-availability",
    "edge-protection",
    "database-resilience",
    "cloud-secrets",
  ],
};

export function isProCapability(value: unknown): value is ProCapability {
  return proCapabilities.includes(value as ProCapability);
}

export function resolveProCapabilities(
  capabilities: ProCapability[],
): ProCapability[] {
  const resolved = new Set<ProCapability>();
  const add = (capability: ProCapability): void => {
    if (resolved.has(capability)) return;
    // Mark before recursing: implications can be mutual (terraform and edge-protection).
    resolved.add(capability);
    for (const implied of PRO_CAPABILITY_IMPLICATIONS[capability] ?? []) add(implied);
  };
  for (const capability of capabilities) add(capability);
  return proCapabilities.filter((capability) => resolved.has(capability));
}
