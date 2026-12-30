import path from "node:path";
import { readFileSync } from "node:fs";
import { ProbeUnsupportedError, type ProbeOutcome } from "./capabilitySpecs";
import type { SupabaseStack } from "./supabase";
import type { CommandSpec, VerifyContext } from "./types";

/**
 * What the Supabase capability specs need beyond HTTP and SQL: the project
 * commands a probe names (`seed`, `synthetic`, `load-test`) and the programs
 * it runs (`realtime-insert`), against verify's local stack.
 */

/** The k6 image the load test runs in; the same pin as the server stacks' Compose load-test service. */
export const K6_IMAGE = "grafana/k6:1.3.0";

/** Throwaway values for the variables config.toml reads with env(...) that a probe checks. */
const KNOWN_CONFIG_ENV: Readonly<Record<string, string>> = {
  SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID: "praxis-verify-github",
  SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET: "praxis-verify-github-secret",
  SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID: "praxis-verify-google",
  SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET: "praxis-verify-google-secret",
};

/**
 * config.toml for a throwaway stack: `supabase start` fetches a third-party
 * auth issuer's OpenID configuration, so without a real CLERK_DOMAIN in the
 * environment the copy's [auth.third_party.clerk] block is turned off. The
 * database, its policies and the pgTAP suites (which set the claims) do not
 * depend on it.
 */
export function withoutUnreachableIssuers(toml: string, env: Readonly<Record<string, string | undefined>>): string {
  if (env.CLERK_DOMAIN?.trim()) return toml;
  let section = "";
  return toml.split("\n").map((line) => {
    const header = /^\s*\[([^\]]+)\]/.exec(line);
    if (header) section = header[1].trim();
    return section === "auth.third_party.clerk" && /^\s*enabled\s*=/.test(line) ? "enabled = false" : line;
  }).join("\n");
}

/**
 * The environment `supabase start` needs for config.toml's env(...) values
 * (provider credentials, the Clerk domain): a throwaway value for each one,
 * so the stack starts without the person's supabase/.env.
 */
export function configTomlEnv(toml: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [, name] of toml.matchAll(/env\(([A-Z][A-Z0-9_]*)\)/g)) {
    env[name] = KNOWN_CONFIG_ENV[name] ?? `praxis-verify-${name.toLowerCase().replace(/_/g, "-")}`;
  }
  // The secret of an Auth hook must have the form of one, or the CLI refuses the configuration.
  for (const [, name] of toml.matchAll(/^\s*secrets\s*=\s*"env\(([A-Z][A-Z0-9_]*)\)"/gm)) {
    env[name] = `v1,whsec_${Buffer.from(`praxis-verify-${name}`.padEnd(32, "-")).toString("base64")}`;
  }
  return env;
}

/** Function variables verify sets for a capability: local services only, never a real provider. */
export function capabilityFunctionEnv(capabilities: readonly string[], projectId: string): Record<string, string> {
  return capabilities.includes("email-tasks")
    ? {
      EMAIL_ENABLED: "true",
      EMAIL_PROVIDER: "mailpit",
      EMAIL_FROM: "praxis-verify@example.com",
      // The stack's Mailpit, as the edge runtime container reaches it on the stack's network.
      MAILPIT_URL: `http://supabase_inbucket_${projectId}:8025`,
    }
    : {};
}

function succeeded(result: { code: number | null; error?: string; timedOut?: boolean }): boolean {
  return result.code === 0 && !result.error && !result.timedOut;
}

/** Runs a project command a spec names. */
export async function supabaseCommand(context: VerifyContext, stack: SupabaseStack, command: string): Promise<ProbeOutcome> {
  const root = context.project.root;
  let spec: CommandSpec;
  switch (command) {
    case "seed": {
      // seed.sql again, as `supabase db reset` would run it after the migrations.
      const sql = readFileSync(path.join(root, "supabase", "seed.sql"), "utf8");
      spec = {
        command: "docker",
        args: ["exec", `supabase_db_${stack.projectId}`, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", sql],
        cwd: root,
        display: "psql -f supabase/seed.sql",
      };
      break;
    }
    case "synthetic":
      spec = {
        command: process.execPath,
        args: [path.join(root, "scripts", "synthetic-check.mjs")],
        cwd: root,
        display: "node scripts/synthetic-check.mjs",
        env: { SYNTHETIC_URL: `${stack.apiUrl}/functions/v1/health`, SYNTHETIC_MAX_MS: "5000" },
      };
      break;
    case "load-test": {
      const port = new URL(stack.apiUrl).port;
      spec = {
        command: "docker",
        args: [
          "run", "--rm", "--add-host=host.docker.internal:host-gateway",
          "-e", `TARGET_URL=http://host.docker.internal:${port}`, "-e", "DURATION=10s", "-e", "REQUEST_RATE=2",
          "-v", `${path.join(root, "load", "k6-health.js")}:/scripts/k6-health.js:ro`,
          K6_IMAGE, "run", "--quiet", "/scripts/k6-health.js",
        ],
        cwd: root,
        display: `docker run ${K6_IMAGE} run load/k6-health.js`,
      };
      break;
    }
    default:
      throw new ProbeUnsupportedError(`the command "${command}" runs in the runtime harness`);
  }
  const result = await context.run(spec, { timeoutMs: 5 * 60 * 1000 });
  if (result.error) throw new Error(`${spec.display} could not start: ${result.error}`);
  return { exitCode: succeeded(result) ? 0 : (result.code ?? 1), text: result.output };
}

interface RealtimeOptions {
  apiUrl: string;
  anonKey: string;
  token: string;
  room: string;
  /** Inserts the row the subscriber should receive. */
  insert: () => Promise<{ status: number; body: string }>;
  timeoutMs?: number;
}

/**
 * Subscribes to INSERTs on public.messages in one room over Supabase
 * Realtime (the Phoenix protocol, with the user's JWT), inserts a row and
 * resolves with the change it receives.
 */
export function realtimeInsert(options: RealtimeOptions): Promise<ProbeOutcome> {
  const Socket = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!Socket) return Promise.reject(new ProbeUnsupportedError("Realtime probes need Node.js 22 or later (a global WebSocket)"));
  const url = `${options.apiUrl.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${encodeURIComponent(options.anonKey)}&vsn=1.0.0`;
  const topic = `realtime:praxis-verify-${options.room}`;
  return new Promise((resolve, reject) => {
    const socket = new Socket(url);
    let inserted = false;
    const timer = setTimeout(() => finish(new Error(`no change arrived on ${topic} within ${(options.timeoutMs ?? 20_000) / 1000}s`)), options.timeoutMs ?? 20_000);
    const finish = (error?: Error, outcome?: ProbeOutcome) => {
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // already closed
      }
      if (error) reject(error);
      else resolve(outcome!);
    };
    const send = (event: string, payload: unknown, ref: string) => socket.send(JSON.stringify({ topic, event, payload, ref, join_ref: "1" }));
    const insert = () => {
      if (inserted) return;
      inserted = true;
      options.insert().then((response) => {
        if (response.status >= 300) finish(new Error(`the insert answered ${response.status}: ${response.body.slice(0, 200)}`));
      }, (error: unknown) => finish(error instanceof Error ? error : new Error(String(error))));
    };
    socket.addEventListener("open", () => {
      send("phx_join", {
        config: {
          broadcast: { self: false },
          presence: { key: "" },
          postgres_changes: [{ event: "INSERT", schema: "public", table: "messages", filter: `room=eq.${options.room}` }],
        },
        access_token: options.token,
      }, "1");
    });
    socket.addEventListener("error", () => finish(new Error(`${url.replace(/apikey=[^&]+/, "apikey=…")} refused the connection`)));
    socket.addEventListener("message", (message: MessageEvent) => {
      let frame: { event?: string; payload?: Record<string, unknown> };
      try {
        frame = JSON.parse(String(message.data));
      } catch {
        return;
      }
      const payload = frame.payload ?? {};
      if (frame.event === "phx_reply" && (payload.status as string) !== "ok") {
        finish(new Error(`Realtime refused the subscription: ${JSON.stringify(payload).slice(0, 300)}`));
      } else if (frame.event === "system" && payload.status === "ok" && String(payload.message ?? "").toLowerCase().includes("subscribed")) {
        insert();
      } else if (frame.event === "postgres_changes") {
        const data = payload.data as { type?: string; record?: { room?: string } } | undefined;
        if (data?.record?.room === options.room) finish(undefined, { json: { event: data.type, room: data.record.room } });
      }
    });
    // Older servers send no system message: insert after a moment anyway.
    setTimeout(insert, 3000);
  });
}
