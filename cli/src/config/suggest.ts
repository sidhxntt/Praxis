/**
 * Helpers that turn "value is unsupported" into an error a person or an agent
 * can act on: the nearest valid value and the full list.
 */

/**
 * UI styles removed in schema version 3, mapped to the hero closest to each in
 * traits and theme. Configurations written by Praxis 1.4.x may still name them.
 */
export const REMOVED_UI_STYLES: Readonly<Record<string, string>> = {
  airbnb: "hana", airtable: "juno", apple: "slate", binance: "sora",
  "bmw-m": "ora", bmw: "commons", bugatti: "apogee", cal: "commons",
  claude: "hana", clay: "limelight", clickhouse: "ora", coinbase: "sora",
  cursor: "quanta", "dell-1996": "juno", discord: "juno", elevenlabs: "apogee",
  expo: "quanta", ferrari: "slate", figma: "limelight", framer: "ora",
  hp: "hana", lamborghini: "apogee", lovable: "sayso", mastercard: "sora",
  meta: "commons", mongodb: "furrow", notion: "hana", nvidia: "ora",
  ollama: "commons", pinterest: "hana", playstation: "apogee", raycast: "apogee",
  revolut: "sora", sentry: "commons", spacex: "apogee", supabase: "quanta",
  tesla: "alpina", uber: "hana", vercel: "quanta", warp: "quanta",
};

export function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[b.length];
}

/** The allowed value closest in spelling, ignoring case. */
export function nearestValue(
  value: unknown,
  allowed: readonly string[],
): string | undefined {
  if (typeof value !== "string" || allowed.length === 0) return undefined;
  const needle = value.toLowerCase();
  let best: string | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of allowed) {
    const score = editDistance(needle, candidate.toLowerCase());
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * `<lead>: "<value>". Did you mean "<nearest>"? Valid values: ...`
 * The lead stays the same sentence it always was, so callers that match on it
 * keep working.
 */
export function unsupportedValue(
  lead: string,
  value: unknown,
  allowed: readonly string[],
  nearest: string | undefined = nearestValue(value, allowed),
): Error {
  const shown = typeof value === "string" ? `"${value}"` : JSON.stringify(value) ?? "nothing";
  const hint = nearest ? ` Did you mean "${nearest}"?` : "";
  return new Error(`${lead}: ${shown}.${hint} Valid values: ${allowed.join(", ")}`);
}
