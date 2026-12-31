export const DAY = 86_400_000;

export function plural(count: number, word: string, many = `${word}s`): string {
  return `${count.toLocaleString("en")} ${count === 1 ? word : many}`;
}

export function ago(at: string): string {
  const seconds = Math.max(0, (Date.now() - Date.parse(at)) / 1000);
  if (seconds < 60) return "just now";
  const [size, name] = ([[31_536_000, "year"], [2_592_000, "month"], [86_400, "day"], [3600, "hour"], [60, "minute"]] as const).find(([step]) => seconds >= step)!;
  return `${plural(Math.floor(seconds / size), name)} ago`;
}

export const date = (at: string | number): string => new Date(at).toLocaleDateString("en", { month: "short", day: "numeric" });

export const moment = (at: string): string =>
  new Date(at).toLocaleString("en", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export function duration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** The start of each of the last `days` calendar days, today last. Counted in dates, so a clock change moves none. */
export function lastDays(days: number): number[] {
  return Array.from({ length: days }, (_, index) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - days + 1 + index);
    return day.getTime();
  });
}

export function dayStart(at: string | number): number {
  const day = new Date(at);
  return day.setHours(0, 0, 0, 0);
}
