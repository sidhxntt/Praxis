// End-to-end check of the running stack: the frontend's typed API client
// (frontend/{{apiClientDirectory}}, generated from backend/openapi/openapi.yaml) calls the
// {{serverStackName}} API the way the frontend does, from the frontend's origin.
//
//   docker compose up --build --wait     the frontend, the API, PostgreSQL and every service
//   {{packageManager}} run e2e                         this script (Node 24 runs TypeScript as is)
//   docker compose down --volumes
//
// CI runs the same steps (.github/workflows/ci.yml, job "End to end"). E2E_API_URL,
// E2E_FRONTEND_URL and E2E_ORIGIN (the frontend's browser origin) point it at another stack.
import { ApiError, createClient } from "../frontend/{{apiClientDirectory}}/index.ts";

const apiUrl = (process.env.E2E_API_URL ?? "http://localhost:{{backendPort}}").replace(/\/+$/, "");
const frontendUrl = (process.env.E2E_FRONTEND_URL ?? "http://localhost:3000").replace(/\/+$/, "");
// The origin the browser sends from the frontend: CORS_ORIGIN in docker-compose.yml allows it.
const origin = (process.env.E2E_ORIGIN ?? frontendUrl).replace(/\/+$/, "");

const api = createClient({ baseUrl: apiUrl, headers: { Origin: origin } });

const failures: string[] = [];
async function check(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    const detail = error instanceof ApiError ? `${error.message} ${JSON.stringify(error.body)}` : String(error);
    failures.push(name);
    console.log(`FAIL  ${name}: ${detail}`);
  }
}
function expect(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

await check("the API is live (typed client)", async () => {
  const body = await api.{{healthLiveOperation}}();
  expect(body.status === "ok", `expected {"status":"ok"}, got ${JSON.stringify(body)}`);
});

await check("the API is ready: PostgreSQL answers (typed client)", async () => {
  const body = await api.{{healthReadyOperation}}();
  expect(body.status === "ready", `expected {"status":"ready"}, got ${JSON.stringify(body)}`);
});

// The health probes answer before every other middleware, so CORS is checked on the API's
// routes: the browser's preflight for a JSON POST, then the response it reads.
await check(`the API lets the frontend's origin (${origin}) call it: CORS preflight`, async () => {
  const response = await fetch(`${apiUrl}/api/v1/praxis-e2e`, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
  });
  const allowed = response.headers.get("access-control-allow-origin");
  expect(response.status < 300, `the preflight answered ${response.status}`);
  expect(allowed === origin, `Access-Control-Allow-Origin is ${JSON.stringify(allowed)}; add ${origin} to CORS_ORIGIN`);
});

await check("the API refuses an origin it does not list", async () => {
  const response = await fetch(`${apiUrl}/api/v1/praxis-e2e`, { headers: { Origin: "https://praxis-e2e.invalid" } });
  await response.arrayBuffer();
  const allowed = response.headers.get("access-control-allow-origin");
  expect(allowed === null, `Access-Control-Allow-Origin is ${JSON.stringify(allowed)} for an unlisted origin`);
});

await check("errors arrive in the shared envelope with a request ID, readable from the frontend", async () => {
  const response = await fetch(`${apiUrl}/api/v1/praxis-e2e`, { headers: { Origin: origin } });
  const body = (await response.json()) as { error?: { status?: number; code?: string; requestId?: string } };
  expect(response.status === 404, `expected 404, got ${response.status}`);
  expect(body.error?.status === 404 && typeof body.error.code === "string", `expected the error envelope, got ${JSON.stringify(body)}`);
  expect(Boolean(body.error?.requestId) && body.error?.requestId === response.headers.get("x-request-id"), "the envelope's requestId must match X-Request-ID");
  expect(response.headers.get("access-control-allow-origin") === origin, "the response does not allow the frontend's origin");
});

await check("the frontend serves its home page", async () => {
  const response = await fetch(frontendUrl);
  expect(response.ok, `GET ${frontendUrl} answered ${response.status}`);
  expect((response.headers.get("content-type") ?? "").includes("text/html"), "the home page is not HTML");
});
// @praxis:e2e-checks

if (failures.length > 0) {
  console.log(`\n${failures.length} end-to-end check(s) failed. docker compose logs shows what the services said.`);
  process.exit(1);
}
console.log("\nEvery end-to-end check passed.");
