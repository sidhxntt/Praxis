// Client for the {{serverStackName}} API in ../backend (every route is under /api/v1).
// Set NEXT_PUBLIC_API_URL in .env; the backend allows this app's origin through CORS_ORIGIN.
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:{{backendPort}}").replace(/\/+$/, "");

/**
 * Where code that runs on the server (server components such as /status, route
 * handlers) calls the API. Inside Docker Compose, localhost is the frontend's
 * own container, so docker-compose.yml sets API_INTERNAL_URL to http://api:{{backendPort}};
 * without it, server-side calls use API_URL too. The browser always uses API_URL.
 */
const SERVER_API_URL = (process.env.API_INTERNAL_URL || API_URL).replace(/\/+$/, "");
const baseUrl = () => (typeof window === "undefined" ? SERVER_API_URL : API_URL);

/**
 * The backend's error envelope: { "error": { status, code, message, details?, requestId } }.
 * @typedef {{ status: number, code: string, message: string, details?: Record<string, string[]>, requestId: string }} ApiErrorBody
 */

/** A non-2xx response. `code`, `details` and `requestId` come from the backend's error envelope. */
export class ApiError extends Error {
  /**
   * @param {number} status
   * @param {ApiErrorBody | undefined} body
   * @param {string} fallback
   */
  constructor(status, body, fallback) {
    super(body?.message ?? fallback);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? "http_error";
    this.details = body?.details;
    this.requestId = body?.requestId;
  }
}

/**
 * @template T
 * @param {string} path
 * @param {RequestInit} [init]
 * @returns {Promise<T>}
 */
export async function apiFetch(path, init = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${baseUrl()}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => undefined);
    throw new ApiError(response.status, body?.error, `${init.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  if (response.status === 204) return undefined;
  return response.json();
}

/**
 * @param {RequestInit} [init]
 * @returns {Promise<{ status: "ok" }>}
 */
export function getHealth(init) {
  return apiFetch("/api/v1/health/live", init);
}
