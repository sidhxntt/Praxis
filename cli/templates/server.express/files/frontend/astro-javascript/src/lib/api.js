// Client for the {{serverStackName}} API in ../backend (every route is under /api/v1).
// Set PUBLIC_API_URL in .env; the backend allows this app's origin through CORS_ORIGIN.
export const API_URL = (import.meta.env.PUBLIC_API_URL || "http://localhost:{{backendPort}}").replace(/\/+$/, "");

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
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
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
