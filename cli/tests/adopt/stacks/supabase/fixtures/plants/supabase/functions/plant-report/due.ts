const DAY = 24 * 60 * 60 * 1000;

/** Days until a plant needs water; one that never got any is a day late. */
export function daysUntilDue(lastWatered: string | null, everyDays: number, today: Date): number {
  if (!lastWatered) return -1;
  const due = Date.parse(lastWatered) + everyDays * DAY;
  return Math.ceil((due - today.getTime()) / DAY);
}
