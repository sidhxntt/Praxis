import { randomBytes } from "node:crypto";
import { stackId } from "./project";
import type { Finding, StepOutcome, VerifyContext } from "./types";

/**
 * Capability probes verify runs against the started stack (spec 7.2): each
 * proves over HTTP that a capability's own code does its job. Until the
 * language-neutral capability specs land (phase 2), a capability without a
 * probe for the project's stack is reported as a note, never a failure.
 */

export interface CapabilityProbe {
  capability: string;
  /** Stacks the probe knows the endpoints of. */
  stacks: readonly string[];
  /** Runs against the API at `base` (http://127.0.0.1:<port>). */
  run(context: VerifyContext, base: string): Promise<StepOutcome>;
}

const TIMEOUT_MS = 10_000;

function failure(capability: string, message: string, fix: string): Finding {
  return { file: null, line: null, rule: `probe/${capability}`, message, fix };
}

function json(body: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(body) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * jwt-auth on Express (src/modules/auth): register a new user, use the token
 * it returns on GET /api/v1/me, and check that the same route refuses a
 * request without a token and one with a forged token.
 */
const expressJwtAuth: CapabilityProbe = {
  capability: "jwt-auth",
  stacks: ["express"],
  async run(context, base) {
    const findings: Finding[] = [];
    const fix = "Check src/modules/auth and src/http/middleware/auth.ts against openapi/openapi.yaml, and the API's logs.";
    const email = `verify-${randomBytes(6).toString("hex")}@example.com`;
    const password = randomBytes(12).toString("hex");
    const registered = await context.request(`${base}/api/v1/auth/register`, { method: "POST", json: { email, password }, timeoutMs: TIMEOUT_MS });
    const token = json(registered.body)?.token;
    if (registered.status !== 201 || typeof token !== "string") {
      findings.push(failure("jwt-auth", `POST /api/v1/auth/register returned ${registered.status}${registered.status === 0 ? ` (${registered.body})` : ""}, expected 201 with a token.`, fix));
      return { ok: false, findings };
    }
    const me = await context.request(`${base}/api/v1/me`, { method: "GET", headers: { authorization: `Bearer ${token}` }, timeoutMs: TIMEOUT_MS });
    const user = json(me.body)?.user as Record<string, unknown> | undefined;
    if (me.status !== 200 || user?.email !== email) {
      findings.push(failure("jwt-auth", `GET /api/v1/me with the token register returned ${me.status}, expected 200 with the new user.`, fix));
    }
    const anonymous = await context.request(`${base}/api/v1/me`, { method: "GET", timeoutMs: TIMEOUT_MS });
    if (anonymous.status !== 401) {
      findings.push(failure("jwt-auth", `GET /api/v1/me without a token returned ${anonymous.status}, expected 401.`, fix));
    }
    const [header, payload] = token.split(".");
    const forged = await context.request(`${base}/api/v1/me`, { method: "GET", headers: { authorization: `Bearer ${header}.${payload}.forged-signature` }, timeoutMs: TIMEOUT_MS });
    if (forged.status !== 401) {
      findings.push(failure("jwt-auth", `GET /api/v1/me with a token whose signature was changed returned ${forged.status}, expected 401.`, fix));
    }
    const login = await context.request(`${base}/api/v1/auth/login`, { method: "POST", json: { email, password: `${password}-wrong` }, timeoutMs: TIMEOUT_MS });
    if (login.status !== 401) {
      findings.push(failure("jwt-auth", `POST /api/v1/auth/login with a wrong password returned ${login.status}, expected 401.`, fix));
    }
    return { ok: findings.length === 0, findings };
  },
};

export const CAPABILITY_PROBES: readonly CapabilityProbe[] = [expressJwtAuth];

/** The probes to run for a project's capabilities, and the capabilities without one for its stack. */
export function probesFor(context: VerifyContext, capabilities: readonly string[]): { probes: CapabilityProbe[]; missing: string[] } {
  const stack = stackId(context.project);
  const probes: CapabilityProbe[] = [];
  const missing: string[] = [];
  for (const capability of capabilities) {
    const probe = CAPABILITY_PROBES.find((item) => item.capability === capability && item.stacks.includes(stack));
    if (probe) probes.push(probe);
    else missing.push(capability);
  }
  return { probes, missing };
}
