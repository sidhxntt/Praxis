export const DEFAULT_PORT = 4000;

/**
 * Reads a TCP port from an environment value. A missing or empty value (as in
 * a freshly copied `.env.example`) means "use the default", never port 0.
 */
export function readPort(value: string | undefined, fallback: number = DEFAULT_PORT): number {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535, received "${value}"`);
  }
  return port;
}

/** Splits a comma-separated environment value, ignoring blanks. */
export function readList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
