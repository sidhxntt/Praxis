// Client for the Express API in ../backend.
// Set NEXT_PUBLIC_API_URL in .env; the backend allows this app's origin through CORS_ORIGIN.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000").replace(/\/+$/, "");

/**
 * @template T
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<T>}
 */
export async function apiFetch(path, init = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  return response.json();
}

/**
 * @param {RequestInit} [init]
 * @returns {Promise<{ status: "ok" }>}
 */
export function getHealth(init) {
  return apiFetch("/health", init);
}
