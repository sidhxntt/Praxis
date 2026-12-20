// Typed client for the Express API in ../backend.
// Angular has no .env loading; change API_URL here (or move it into an environment file)
// when the backend runs elsewhere. The backend allows http://localhost:4200 through CORS_ORIGIN.
export const API_URL = "http://localhost:4000";

export interface HealthResponse {
  status: "ok";
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    throw new Error(`${init.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

export function getHealth(init?: RequestInit): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/health", init);
}
