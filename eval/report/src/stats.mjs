// The statistics the report uses: means with 95% confidence intervals for
// measured numbers, Wilson intervals for pass rates, and a difference with its
// interval for comparing two arms or two Praxis versions.
//
// Nothing here is Praxis-specific; it is the analysis the preregistration
// promises (eval/PREREGISTRATION.md).

/** Student-t critical values for a 95% two-sided interval, by degrees of freedom. */
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086,
  2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042,
];

export const tCritical = (df) => (df < 1 ? Number.NaN : df <= T95.length ? T95[df - 1] : 1.96);

export const mean = (values) => (values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length);

export function standardDeviation(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1));
}

const round = (value, places = 4) => (Number.isFinite(value) ? Number(value.toFixed(places)) : null);

/**
 * Mean with a 95% confidence interval. With one observation the interval is
 * unknown, and the report says so rather than showing a point as if it were
 * measured.
 */
export function meanWithInterval(values) {
  const n = values.length;
  if (n === 0) return { n: 0, mean: null, sd: null, low: null, high: null };
  const average = mean(values);
  if (n === 1) return { n, mean: round(average), sd: null, low: null, high: null };
  const sd = standardDeviation(values);
  const margin = tCritical(n - 1) * (sd / Math.sqrt(n));
  return { n, mean: round(average), sd: round(sd), low: round(average - margin), high: round(average + margin) };
}

/** Wilson score interval for a pass rate: steady with few runs and at 0 or 1. */
export function passRate(passed, total) {
  if (total === 0) return { n: 0, rate: null, low: null, high: null };
  const z = 1.96;
  const rate = passed / total;
  const denominator = 1 + (z * z) / total;
  const centre = (rate + (z * z) / (2 * total)) / denominator;
  const spread = (z * Math.sqrt((rate * (1 - rate)) / total + (z * z) / (4 * total * total))) / denominator;
  return { n: total, passed, rate: round(rate), low: round(Math.max(0, centre - spread)), high: round(Math.min(1, centre + spread)) };
}

/**
 * The difference between two groups of measurements (Welch), with a 95%
 * interval. Positive means the first group is larger.
 */
export function difference(first, second) {
  if (first.length === 0 || second.length === 0) return { difference: null, low: null, high: null, n: [first.length, second.length] };
  const [a, b] = [mean(first), mean(second)];
  if (first.length === 1 && second.length === 1) return { difference: round(a - b), low: null, high: null, n: [1, 1] };
  const [va, vb] = [standardDeviation(first) ** 2 / first.length, standardDeviation(second) ** 2 / second.length];
  const standardError = Math.sqrt(va + vb);
  const df = standardError === 0 ? first.length + second.length - 2 : (va + vb) ** 2 / ((va * va) / Math.max(1, first.length - 1) + (vb * vb) / Math.max(1, second.length - 1));
  const margin = tCritical(Math.max(1, Math.floor(df))) * standardError;
  return { difference: round(a - b), low: round(a - b - margin), high: round(a - b + margin), n: [first.length, second.length] };
}

/** Formats an interval for a table cell. */
export function formatInterval(summary, places = 2) {
  if (!summary || summary.mean === null) return "—";
  const value = Number(summary.mean).toFixed(places);
  if (summary.low === null) return `${value} (1 run)`;
  return `${value} [${Number(summary.low).toFixed(places)}, ${Number(summary.high).toFixed(places)}]`;
}

/** Formats a pass rate as a percentage with its interval. */
export function formatRate(summary) {
  if (!summary || summary.rate === null) return "—";
  const percent = (value) => `${(value * 100).toFixed(0)}%`;
  return `${percent(summary.rate)} [${percent(summary.low)}, ${percent(summary.high)}] (${summary.passed}/${summary.n})`;
}
