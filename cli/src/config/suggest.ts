/**
 * Helpers that turn "value is unsupported" into an error a person or an agent
 * can act on: the nearest valid value and the full list.
 */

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

/**
 * The allowed value closest in spelling, ignoring case, when it is close
 * enough to be a likely typo ("mongodb" -> "mongo"). A value that resembles
 * nothing ("sqlite") gets no suggestion rather than a misleading one.
 */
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
  if (best === undefined) return undefined;
  const tolerance = Math.max(2, Math.ceil(Math.min(needle.length, best.length) / 3));
  if (bestScore <= tolerance) return best;
  // A shortened value ("front" for "frontend", "redis" for "redis-cache") that
  // only one allowed value starts with, or has as one of its words.
  if (needle.length < 3) return undefined;
  const partial = allowed.filter((candidate) => {
    const lowered = candidate.toLowerCase();
    return lowered.startsWith(needle) || lowered.split(/[-.]/).includes(needle);
  });
  return partial.length === 1 ? partial[0] : undefined;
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
): UnsupportedValueError {
  return new UnsupportedValueError(lead, value, allowed, nearest);
}

/**
 * A value outside the allowed list. The message always ends with the valid
 * values; the fields carry the same facts for machine-readable output.
 */
export class UnsupportedValueError extends Error {
  readonly validValues: readonly string[];
  constructor(
    readonly lead: string,
    readonly value: unknown,
    allowed: readonly string[],
    readonly suggestion: string | undefined,
  ) {
    const shown = typeof value === "string" ? `: "${value}"` : value === undefined ? "" : `: ${JSON.stringify(value)}`;
    const hint = suggestion ? ` Did you mean "${suggestion}"?` : "";
    super(`${lead}${shown}.${hint} Valid values: ${allowed.join(", ")}`);
    this.name = "UnsupportedValueError";
    this.validValues = [...allowed];
  }
}

/**
 * A landing-page template Praxis does not have. Praxis 2.0 replaced every
 * earlier style, so an older configuration gets the whole list; a suggestion is
 * made only for a one-letter slip, because the names are too short for more.
 */
export function unsupportedUiStyle(value: unknown, allowed: readonly string[]): UnsupportedValueError {
  const nearest = typeof value === "string"
    ? allowed.find((id) => editDistance(value.toLowerCase(), id) <= 1)
    : undefined;
  const error = unsupportedValue("frontend UI style is unsupported", value, allowed, nearest);
  if (!nearest) error.message = error.message.replace(" Valid values:", " Praxis 2.0 replaced every earlier landing-page style. Valid values:");
  return error;
}
