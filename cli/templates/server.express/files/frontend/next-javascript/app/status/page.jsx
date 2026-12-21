import { API_URL, getHealth } from "../../lib/api";

// Rendered on each request so the page reflects whether the backend is up right now.
export const dynamic = "force-dynamic";

export default async function StatusPage() {
  let status = "unreachable";
  try {
    status = (await getHealth({ cache: "no-store" })).status;
  } catch {
    // The backend is not running or API_URL points elsewhere.
  }
  return (
    <main className="grid min-h-screen place-items-center">
      <div className="text-center">
        <h1 className="text-2xl font-semibold">API status</h1>
        <p className="mt-2 text-slate-600">
          {API_URL}/api/v1/health/live: <strong>{status}</strong>
        </p>
      </div>
    </main>
  );
}
