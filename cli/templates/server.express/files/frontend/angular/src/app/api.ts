// Typed client for the {{serverStackName}} API in ../backend (every route is under /api/v1).
// Angular has no .env loading; change API_URL here (or move it into an environment file)
// when the backend runs elsewhere. The backend allows http://localhost:4200 through CORS_ORIGIN.
// For a client typed from every route, run from the workspace root:
//   npx praxiflow client backend/openapi/openapi.yaml --out frontend/src/api
export const API_URL = "http://localhost:{{backendPort}}";

export interface HealthResponse {
  status: "ok";
}

/** The backend's error envelope: { "error": { status, code, message, details?, requestId } }. */
export interface ApiErrorBody {
  status: number;
  code: string;
  message: string;
  details?: Record<string, string[]>;
  requestId: string;
}

/** A non-2xx response. `code`, `details` and `requestId` come from the backend's error envelope. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, string[]> | undefined;
  readonly requestId: string | undefined;

  constructor(status: number, body: ApiErrorBody | undefined, fallback: string) {
    super(body?.message ?? fallback);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? "http_error";
    this.details = body?.details;
    this.requestId = body?.requestId;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { error?: ApiErrorBody } | undefined;
    throw new ApiError(response.status, body?.error, `${init.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function getHealth(init?: RequestInit): Promise<HealthResponse> {
  return apiFetch<HealthResponse>("/api/v1/health/live", init);
}
