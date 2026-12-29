import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  capabilitySpecs,
  httpExecutor,
  ProbeUnsupportedError,
  runSpec,
  SPEC_STACKS,
  specsFor,
  type CapabilitySpec,
  type ProbeExecutors,
  type SpecResult,
  type SpecStack,
} from "./capabilitySpecs";
import { apiPrefixOf, withApiPrefix } from "../foundation/model";
import { DEFAULT_API_PREFIX } from "../foundation/types";
import { stackId } from "./project";
import type { Finding, VerifyContext } from "./types";

/**
 * The capability probes verify runs against the started Compose stack: the
 * language-neutral capability specs (spec 7.2, cli/scripts/runtime/capabilities/specs),
 * the same files Praxis's runtime harness runs on every stack. Verify runs the
 * probes it can reach from outside the stack: HTTP calls to the API or to a
 * service's published port, stopping and starting a Compose service, and checks
 * of the project's files. Program, log, SQL, WebSocket and tool probes run in
 * the harness, so a spec that has them is reported as partly run, never failed.
 */

/** What the runtime step gives the probes: the API's base URL, the published port of a service, and docker compose. */
export interface ProbeEnvironment {
  /** http://127.0.0.1:<port> of the API. */
  base: string;
  /** http://127.0.0.1:<port> for a service's container port, or undefined when it is not published. */
  published(service: string, port: number): Promise<string | undefined>;
  /** Runs `docker compose <args>` for the stack; resolves to whether it succeeded and its output. */
  compose(args: string[]): Promise<{ ok: boolean; output: string }>;
}

const TIMEOUT_MS = 10_000;

function executors(context: VerifyContext, environment: ProbeEnvironment): ProbeExecutors {
  return {
    http: httpExecutor(async (target) => {
      if (target === "api") return environment.base;
      const match = /^([a-z0-9-]+):(\d+)$/.exec(target);
      if (!match) throw new ProbeUnsupportedError(`calls ${target}, which the runtime harness provides`);
      const url = await environment.published(match[1]!, Number(match[2]));
      if (!url) throw new ProbeUnsupportedError(`the ${match[1]} service does not publish port ${match[2]}`);
      return url;
    }, (url, options) => context.request(url, { ...options, timeoutMs: TIMEOUT_MS })),
    async service(probe) {
      const result = await environment.compose([probe.action!, probe.service!]);
      if (!result.ok) throw new Error(`docker compose ${probe.action} ${probe.service} failed: ${result.output.slice(-500)}`);
      return {};
    },
    file: fileExecutor(context),
  };
}

/** The `file` probe: a file of the project contains or matches what the spec says. */
export function fileExecutor(context: VerifyContext): NonNullable<ProbeExecutors["file"]> {
  return async (probe) => {
    let text: string;
    try {
      text = await readFile(path.join(context.project.root, probe.file!), "utf8");
    } catch {
      if (probe.exists === false) return {};
      throw new Error(`${probe.file} does not exist`);
    }
    if (probe.byCloud) throw new ProbeUnsupportedError("checks per cloud run in the runtime harness");
    for (const needle of probe.contains ?? []) if (!text.includes(needle)) throw new Error(`${probe.file} does not contain ${JSON.stringify(needle)}`);
    const matches = (probe.matches ?? []).map((expression) => {
      const match = new RegExp(expression).exec(text);
      if (!match) throw new Error(`${probe.file} does not match /${expression}/`);
      return match;
    });
    // A later probe can use the first one's groups ("match.1"), as in the runtime harness.
    return { text, json: { match: matches[0] && [...matches[0]] } };
  };
}

function isSpecStack(stack: string): stack is SpecStack {
  return (SPEC_STACKS as readonly string[]).includes(stack);
}

export interface ProbeRun {
  results: SpecResult[];
  /** Capabilities without a spec (none today) or on a stack the specs do not cover. */
  missing: string[];
}

/** Runs the specs of a project's capabilities against its running stack. */
export async function runCapabilityProbes(
  context: VerifyContext,
  capabilities: readonly string[],
  environment: ProbeEnvironment,
  specs: readonly CapabilitySpec[] = capabilitySpecs(),
): Promise<ProbeRun> {
  return runCapabilitySpecs(context, capabilities, executors(context, environment), {}, specs);
}

/**
 * Runs the specs of a project's capabilities with the given executors and
 * services ({service.<name>.<field>} references): the Compose stack's above,
 * the local Supabase stack's in steps/supabase.ts.
 */
export async function runCapabilitySpecs(
  context: VerifyContext,
  capabilities: readonly string[],
  probeExecutors: ProbeExecutors,
  services: Record<string, unknown>,
  specs: readonly CapabilitySpec[] = capabilitySpecs(),
): Promise<ProbeRun> {
  const stack = stackId(context.project);
  // The specs are written for "/api/v1": paths, metric labels and cookie paths follow the project's prefix.
  const prefix = apiPrefixOf(context.project.record);
  const own = prefix === DEFAULT_API_PREFIX ? specs : (JSON.parse(withApiPrefix(JSON.stringify(specs), prefix)) as CapabilitySpec[]).map((spec, index) => ({
    ...spec,
    // nginx serves the API; Prometheus and the like have paths of their own.
    probes: spec.probes.map((probe, at) => (probe.target && !/^(api$|nginx:)/.test(probe.target) ? { ...probe, path: specs[index].probes[at].path } : probe)),
  }));
  const selected = specsFor(capabilities, own);
  const missing = capabilities.filter((capability) => !selected.some((spec) => spec.capability === capability));
  if (!isSpecStack(stack)) return { results: [], missing: [...capabilities] };
  const results: SpecResult[] = [];
  const nonce = randomBytes(6).toString("hex");
  const name = context.project.name;
  for (const spec of selected) {
    results.push(await runSpec(spec, {
      stack,
      executors: probeExecutors,
      scope: { nonce, project: { name, root: context.project.root }, services },
      sleep: context.sleep,
    }));
  }
  return { results, missing };
}

/** The findings of a probe run: one per failed probe, and one note for what verify did not run. */
export function probeFindings(run: ProbeRun, describe: string): Finding[] {
  const findings: Finding[] = [];
  for (const result of run.results) {
    for (const probe of result.probes.filter((item) => item.status === "failed")) {
      findings.push({
        file: null,
        line: null,
        rule: `probe/${result.capability}`,
        message: `${result.capability}: ${probe.title}: ${probe.detail ?? "failed"}.`,
        fix: `Run the ${result.capability} spec's probe "${probe.id}" by hand against the running stack (cli/scripts/runtime/capabilities/specs/${result.capability}.json in the Praxis repository describes it), and check the API's logs.`,
      });
    }
  }
  const notRun = run.results.filter((result) => result.probes.some((probe) => probe.status === "unsupported")).map((result) => result.capability);
  const pending = run.results.filter((result) => result.probes.some((probe) => probe.status === "pending")).map((result) => result.capability);
  if (notRun.length > 0 || run.missing.length > 0) {
    const names = [...run.missing, ...notRun];
    findings.push({
      file: null,
      line: null,
      rule: "verify/not-available",
      message: `Part of the capability spec for ${names.join(", ")} on ${describe} runs only in the Praxis runtime harness (programs, logs, SQL, WebSockets, tools), so verify did not exercise it.`,
      fix: "No action needed: verify ran every HTTP probe of these specs.",
    });
  }
  if (pending.length > 0) {
    findings.push({
      file: null,
      line: null,
      rule: "verify/pending",
      message: `Some behaviour in the spec for ${pending.join(", ")} is not built on ${describe} yet, so it was not checked.`,
      fix: "No action needed: a later praxiflow release adds it.",
    });
  }
  return findings;
}
