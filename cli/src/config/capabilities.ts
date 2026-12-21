/**
 * The 29 operational capabilities, what each implies, and where each applies.
 *
 * Moved here from config/pro.ts for Praxis 2.0 (spec section 7.1): there is no
 * "Pro" project type any more, and the same capability list serves every
 * server stack. config/pro.ts re-exports the old names for one release.
 *
 * Three capabilities are chosen through the authentication question (they
 * keep their IDs and implications), and two through the infrastructure
 * question; the rest are chosen directly.
 */

export const CAPABILITIES = [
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

export type Capability = (typeof CAPABILITIES)[number];

export const CLOUD_PROVIDERS = ["aws", "azure", "gcp"] as const;
export type CloudProvider = (typeof CLOUD_PROVIDERS)[number];

/** Chosen through backend.auth (provider "jwt", social, fineGrained), never in capabilities.requested. */
export const AUTH_CAPABILITIES = ["jwt-auth", "social-auth", "fine-grained-auth"] as const satisfies readonly Capability[];
export type AuthCapability = (typeof AUTH_CAPABILITIES)[number];

/** Chosen through backend.infrastructure (kubernetes, terraform), never in capabilities.requested. */
export const INFRASTRUCTURE_CAPABILITIES = ["kubernetes", "terraform"] as const satisfies readonly Capability[];
export type InfrastructureCapability = (typeof INFRASTRUCTURE_CAPABILITIES)[number];

/** The capabilities that may appear in backend.capabilities.requested. */
export const REQUESTABLE_CAPABILITIES: readonly Capability[] = CAPABILITIES.filter(
  (capability) =>
    !(AUTH_CAPABILITIES as readonly string[]).includes(capability)
    && !(INFRASTRUCTURE_CAPABILITIES as readonly string[]).includes(capability),
);

/**
 * Capabilities pre-ticked in the interactive builder. The Kubernetes reliability entries are
 * offered, and pre-ticked, only after Kubernetes is chosen, so accepting the defaults never
 * selects a capability that would write nothing.
 */
export const RECOMMENDED_CAPABILITIES: readonly Capability[] = [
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
export const CAPABILITY_IMPLICATIONS: Readonly<Partial<Record<Capability, readonly Capability[]>>> = {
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

export function isCapability(value: unknown): value is Capability {
  return CAPABILITIES.includes(value as Capability);
}

/** Orders capabilities as CAPABILITIES lists them, without duplicates. */
export function canonicalCapabilities(capabilities: Iterable<Capability>): Capability[] {
  const set = new Set(capabilities);
  return CAPABILITIES.filter((capability) => set.has(capability));
}

/**
 * The closure of `capabilities` under CAPABILITY_IMPLICATIONS, in canonical
 * order. `keep` decides which implications are followed: on a serverless
 * platform an implied capability that does not apply (Redis for jobs, say) is
 * provided by the platform instead, so it is not added.
 */
export function resolveCapabilities(
  capabilities: Iterable<Capability>,
  keep: (implied: Capability) => boolean = () => true,
): Capability[] {
  const resolved = new Set<Capability>();
  const add = (capability: Capability): void => {
    if (resolved.has(capability)) return;
    // Mark before recursing: implications can be mutual (terraform and edge-protection).
    resolved.add(capability);
    for (const implied of CAPABILITY_IMPLICATIONS[capability] ?? []) {
      if (keep(implied)) add(implied);
    }
  };
  for (const capability of capabilities) add(capability);
  return canonicalCapabilities(resolved);
}

export const SERVERLESS_PLATFORMS = ["convex", "supabase"] as const;
export type ServerlessPlatform = (typeof SERVERLESS_PLATFORMS)[number];

const PLATFORM_MANAGED =
  "is platform-managed on a serverless backend, so Praxis does not offer it there";

/**
 * Spec section 6.4: what applies on each serverless platform. A capability
 * that does not apply is refused with the one-line reason given here, in the
 * validator's error and in `praxiflow options`.
 */
const SERVERLESS_REFUSALS: Readonly<Partial<Record<Capability, Partial<Record<ServerlessPlatform, string>>>>> = {
  "jwt-auth": {
    convex: "jwt-auth is the server stacks' built-in JWT provider; on Convex use platform auth or Clerk (backend.auth.provider)",
    supabase: "jwt-auth is the server stacks' built-in JWT provider; on Supabase use Supabase Auth or Clerk (backend.auth.provider)",
  },
  "redis-cache": { convex: `redis-cache ${PLATFORM_MANAGED}`, supabase: `redis-cache ${PLATFORM_MANAGED}` },
  kafka: { convex: `kafka ${PLATFORM_MANAGED}`, supabase: `kafka ${PLATFORM_MANAGED}` },
  prometheus: { convex: `prometheus ${PLATFORM_MANAGED}`, supabase: `prometheus ${PLATFORM_MANAGED}` },
  opentelemetry: { convex: `opentelemetry ${PLATFORM_MANAGED}`, supabase: `opentelemetry ${PLATFORM_MANAGED}` },
  elk: { convex: `elk ${PLATFORM_MANAGED}`, supabase: `elk ${PLATFORM_MANAGED}` },
  nginx: { convex: `nginx ${PLATFORM_MANAGED}`, supabase: `nginx ${PLATFORM_MANAGED}` },
  kubernetes: { convex: `kubernetes ${PLATFORM_MANAGED}`, supabase: `kubernetes ${PLATFORM_MANAGED}` },
  terraform: { convex: `terraform ${PLATFORM_MANAGED}`, supabase: `terraform ${PLATFORM_MANAGED}` },
  autoscaling: { convex: `autoscaling ${PLATFORM_MANAGED}`, supabase: `autoscaling ${PLATFORM_MANAGED}` },
  "high-availability": { convex: `high-availability ${PLATFORM_MANAGED}`, supabase: `high-availability ${PLATFORM_MANAGED}` },
  "edge-protection": { convex: `edge-protection ${PLATFORM_MANAGED}`, supabase: `edge-protection ${PLATFORM_MANAGED}` },
  "database-resilience": { convex: `database-resilience ${PLATFORM_MANAGED}`, supabase: `database-resilience ${PLATFORM_MANAGED}` },
  "disaster-recovery": { convex: `disaster-recovery ${PLATFORM_MANAGED}`, supabase: `disaster-recovery ${PLATFORM_MANAGED}` },
  "cloud-secrets": { convex: `cloud-secrets ${PLATFORM_MANAGED}`, supabase: `cloud-secrets ${PLATFORM_MANAGED}` },
  "compliance-audit": {
    convex: `compliance-audit ${PLATFORM_MANAGED}`,
    supabase: "compliance-audit is not offered on Supabase yet (an audit table with triggers is planned for phase 4)",
  },
};

/** Why `capability` cannot be used on `platform`, or undefined when it applies. */
export function serverlessRefusal(capability: Capability, platform: ServerlessPlatform): string | undefined {
  return SERVERLESS_REFUSALS[capability]?.[platform];
}

/** The capabilities that apply on `platform`, in canonical order. */
export function serverlessCapabilities(platform: ServerlessPlatform): Capability[] {
  return CAPABILITIES.filter((capability) => !serverlessRefusal(capability, platform));
}

/** Per platform, each refused capability with its reason; for `praxiflow options`. */
export function serverlessRefusals(): Record<ServerlessPlatform, Partial<Record<Capability, string>>> {
  const result = {} as Record<ServerlessPlatform, Partial<Record<Capability, string>>>;
  for (const platform of SERVERLESS_PLATFORMS) {
    const refusals: Partial<Record<Capability, string>> = {};
    for (const capability of CAPABILITIES) {
      const reason = serverlessRefusal(capability, platform);
      if (reason) refusals[capability] = reason;
    }
    result[platform] = refusals;
  }
  return result;
}
