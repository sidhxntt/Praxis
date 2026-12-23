import { InMemoryProvider, OpenFeature, type Client } from "@openfeature/server-sdk";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Feature flags (the feature-flags capability) through OpenFeature, the
 * vendor-neutral flag API. The provider is in memory and built from
 * FEATURE_FLAGS, exactly as on the Go stack; to manage flags in a service
 * (flagd, LaunchDarkly, Unleash, ...), install that vendor's OpenFeature
 * provider in `start` below. Callers do not change.
 *
 * Modules receive `flags` from the composition root and ask
 * `flags.enabled("new-checkout", false, user.id)`; an unknown flag, or a
 * provider that cannot answer, returns the fallback.
 */

export interface FlagsAdapter extends LifecycleComponent {
  readonly client: Client;
  /** The flag's value for `subject` (a user or tenant ID), or `fallback` when the flag is unknown. */
  enabled(key: string, fallback: boolean, subject?: string): Promise<boolean>;
}

type FlagConfiguration = ConstructorParameters<typeof InMemoryProvider>[0];

/** OpenFeature's in-memory flag configuration for the parsed FEATURE_FLAGS. */
export function inMemoryFlags(definitions: AppConfig["flags"]["definitions"]): NonNullable<FlagConfiguration> {
  return Object.fromEntries(
    Object.entries(definitions).map(([name, value]) => [
      name,
      { variants: { on: true, off: false }, defaultVariant: value ? "on" : "off", disabled: false },
    ]),
  );
}

/** `domain` scopes the provider to this API, so a library's own OpenFeature use never sees these flags. */
export function createFlags(config: AppConfig["flags"], logger: Logger, domain: string): FlagsAdapter {
  const client = OpenFeature.getClient(domain);
  return {
    name: "flags",
    client,
    async start() {
      await OpenFeature.setProviderAndWait(domain, new InMemoryProvider(inMemoryFlags(config.definitions)));
      logger.info({ flags: Object.keys(config.definitions).length }, "feature flags loaded");
    },
    async stop() {
      await OpenFeature.close();
    },
    enabled(key, fallback, subject) {
      return client.getBooleanValue(key, fallback, subject ? { targetingKey: subject } : {});
    },
  };
}
