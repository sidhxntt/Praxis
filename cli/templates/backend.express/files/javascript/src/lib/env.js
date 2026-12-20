export const DEFAULT_PORT = 4000;

/**
 * Reads a TCP port from an environment value. A missing or empty value (as in
 * a freshly copied `.env.example`) means "use the default", never port 0.
 * @param {string | undefined} value
 * @param {number} [fallback]
 * @returns {number}
 */
export function readPort(value, fallback = DEFAULT_PORT) {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT must be an integer from 0 to 65535, received "${value}"`);
  }
  return port;
}

/**
 * Splits a comma-separated environment value, ignoring blanks.
 * @param {string | undefined} value
 * @returns {string[]}
 */
export function readList(value) {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
