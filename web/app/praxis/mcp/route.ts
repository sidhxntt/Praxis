/**
 * The praxis MCP server: from an idea to the command that creates the project,
 * plus the docs tools. Built like /mcp (app/mcp/route.ts): streamable HTTP,
 * stateless (a server per request), read only, no login and a bounded body.
 */
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createPraxisServer } from "@/lib/praxis-mcp";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The largest call carries the PRD once: PRD_LIMITS.max characters, JSON-escaped. */
const MAX_BODY_BYTES = 192 * 1024;
const MAX_BATCH = 5;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
};

function refuse(status: number, code: number, message: string, headers: Record<string, string> = {}) {
  return Response.json({ jsonrpc: "2.0", error: { code, message }, id: null }, { status, headers: { ...CORS, ...headers } });
}

/** The body as text, or nothing once it passes the limit. */
async function readBody(request: Request): Promise<string | undefined> {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return undefined;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks).toString("utf8");
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
}

/**
 * Every POST has its own server, so a cancellation can only name a request of
 * the same batch, and a cancelled request is never answered: the call would hang
 * until the platform ends it.
 */
function isCancellation(message: unknown) {
  return (message as { method?: unknown } | null)?.method === "notifications/cancelled";
}

export async function POST(request: Request) {
  const body = await readBody(request);
  if (body === undefined) return refuse(413, -32600, `Request larger than ${MAX_BODY_BYTES} bytes`);
  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(body);
  } catch {
    return refuse(400, -32700, "Parse error: the body is not JSON");
  }
  if (Array.isArray(parsedBody)) {
    if (!parsedBody.length) return refuse(400, -32600, "An empty batch");
    if (parsedBody.length > MAX_BATCH) return refuse(400, -32600, `At most ${MAX_BATCH} messages at once`);
    parsedBody = parsedBody.filter((message) => !isCancellation(message));
    if ((parsedBody as unknown[]).length === 0) return new Response(null, { status: 202, headers: CORS });
  }

  const server = createPraxisServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request, { parsedBody });
    for (const [name, value] of Object.entries(CORS)) response.headers.set(name, value);
    return response;
  } finally {
    await server.close();
  }
}

/** No sessions and no server-sent stream, so there is nothing to GET or DELETE. */
function notAllowed() {
  return refuse(405, -32000, `This is an MCP server (streamable HTTP). Add ${SITE_URL}/praxis/mcp to your agent's MCP settings.`, { Allow: "POST, OPTIONS" });
}

export const GET = notAllowed;
export const DELETE = notAllowed;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
