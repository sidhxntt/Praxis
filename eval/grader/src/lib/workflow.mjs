// Reads GitHub Actions workflows and turns each job into a plan the grader can
// run locally: which steps are shell commands, which are actions it can stand in
// for, and which cannot run outside GitHub (with the reason).

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { IMAGES } from "./docker.mjs";

export async function readWorkflows(root) {
  const directory = join(root, ".github", "workflows");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => /\.ya?ml$/.test(file))
    .sort()
    .map((file) => {
      const path = `.github/workflows/${file}`;
      try {
        return { file: path, doc: parse(readFileSync(join(directory, file), "utf8")) };
      } catch (error) {
        return { file: path, doc: null, error: String(error?.message ?? error) };
      }
    });
}

// ---------------------------------------------------------------------------
// Expressions

export const UNKNOWN = Symbol("unknown");

function tokenize(source) {
  const tokens = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === "'") {
      let value = "";
      index += 1;
      while (index < source.length) {
        if (source[index] === "'" && source[index + 1] === "'") { value += "'"; index += 2; continue; }
        if (source[index] === "'") break;
        value += source[index];
        index += 1;
      }
      index += 1;
      tokens.push({ type: "literal", value });
      continue;
    }
    const two = source.slice(index, index + 2);
    if (["==", "!=", "&&", "||", "<=", ">="].includes(two)) { tokens.push({ type: "op", value: two }); index += 2; continue; }
    if ("!()<>,".includes(char)) { tokens.push({ type: "op", value: char }); index += 1; continue; }
    const word = /^[A-Za-z_][\w.*-]*|^-?\d+(?:\.\d+)?/.exec(source.slice(index));
    if (!word) throw new Error(`Unsupported expression near "${source.slice(index)}"`);
    tokens.push({ type: "word", value: word[0] });
    index += word[0].length;
  }
  return tokens;
}

/**
 * Evaluates a GitHub Actions expression with the env context and the job
 * status. Any other context (github, secrets, steps, needs, matrix, vars...)
 * makes the result UNKNOWN, which callers treat as "cannot run locally".
 */
export function evaluateExpression(source, { env = {}, jobFailed = false } = {}) {
  const tokens = tokenize(String(source).replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, "$1"));
  let position = 0;
  const peek = () => tokens[position];
  const next = () => tokens[position++];
  const truthy = (value) => (value === UNKNOWN ? UNKNOWN : value !== "" && value !== false && value !== 0 && value !== null && value !== undefined);

  function primary() {
    const token = next();
    if (!token) throw new Error("Unexpected end of expression");
    if (token.type === "literal") return token.value;
    if (token.type === "op" && token.value === "(") {
      const value = or();
      next();
      return value;
    }
    if (token.type === "op" && token.value === "!") {
      const value = truthy(unary());
      return value === UNKNOWN ? UNKNOWN : !value;
    }
    if (token.type === "word") {
      if (peek()?.value === "(") {
        next();
        let depth = 1;
        while (depth > 0 && position < tokens.length) {
          const inner = next();
          if (inner.value === "(") depth += 1;
          if (inner.value === ")") depth -= 1;
        }
        switch (token.value) {
          case "always": return true;
          case "success": return !jobFailed;
          case "failure": return jobFailed;
          case "cancelled": return false;
          default: return UNKNOWN;
        }
      }
      if (token.value === "true") return true;
      if (token.value === "false") return false;
      if (token.value === "null") return null;
      if (/^-?\d/.test(token.value)) return Number(token.value);
      const [context, ...path] = token.value.split(".");
      if (context === "env" && path.length === 1) return env[path[0]] ?? "";
      return UNKNOWN;
    }
    throw new Error(`Unexpected token ${token.value}`);
  }
  function unary() { return primary(); }
  function comparison() {
    let left = unary();
    while (peek() && ["==", "!=", "<", ">", "<=", ">="].includes(peek().value)) {
      const op = next().value;
      const right = unary();
      if (left === UNKNOWN || right === UNKNOWN) { left = UNKNOWN; continue; }
      const a = typeof left === "string" ? left.toLowerCase() : left;
      const b = typeof right === "string" ? right.toLowerCase() : right;
      if (op === "==") left = a === b;
      else if (op === "!=") left = a !== b;
      else left = UNKNOWN;
    }
    return left;
  }
  function and() {
    let left = comparison();
    while (peek()?.value === "&&") {
      next();
      const right = comparison();
      const l = truthy(left);
      const r = truthy(right);
      left = l === false || r === false ? false : (l === UNKNOWN || r === UNKNOWN ? UNKNOWN : right);
    }
    return left;
  }
  function or() {
    let left = and();
    while (peek()?.value === "||") {
      next();
      const right = and();
      const l = truthy(left);
      const r = truthy(right);
      left = l === true ? left : r === true ? right : (l === UNKNOWN || r === UNKNOWN ? UNKNOWN : right);
    }
    return left;
  }
  const value = or();
  if (position < tokens.length) throw new Error(`Unexpected token ${tokens[position].value}`);
  return value;
}

/** GitHub runs a step when its `if` (wrapped in success() unless it names a status function) is true. */
export function shouldRunStep(condition, context) {
  if (condition === undefined || condition === null || condition === "") return context.jobFailed ? false : true;
  const text = String(condition);
  const wrapped = /\b(?:always|success|failure|cancelled)\s*\(/.test(text) ? text : `success() && (${text.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, "$1")})`;
  const value = evaluateExpression(wrapped, context);
  if (value === UNKNOWN) return UNKNOWN;
  return value !== "" && value !== false && value !== 0 && value !== null && value !== undefined;
}

/** Replaces ${{ env.X }} in a string; returns the expressions it could not resolve. */
export function substitute(text, env) {
  const unresolved = [];
  const value = String(text).replace(/\$\{\{([\s\S]*?)\}\}/g, (whole, inner) => {
    const match = /^\s*env\.([A-Za-z_]\w*)\s*$/.exec(inner);
    if (match) return env[match[1]] ?? "";
    unresolved.push(whole.trim());
    return whole;
  });
  return { value, unresolved };
}

/** Splits a docker options string ("--health-cmd \"pg_isready -U app\" --health-retries 10"). */
export function splitShellWords(text) {
  const words = [];
  let current = "";
  let quote = null;
  let started = false;
  for (const char of String(text ?? "")) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; started = true; continue; }
    if (/\s/.test(char)) {
      if (started) words.push(current);
      current = "";
      started = false;
      continue;
    }
    current += char;
    started = true;
  }
  if (started) words.push(current);
  return words;
}

// ---------------------------------------------------------------------------
// Job plans

const actionName = (uses) => String(uses).split("@")[0];

/** Picks the Node.js image for a job from its setup-node step. */
export function nodeImageFor(steps) {
  const setup = steps.find((step) => step?.uses && actionName(step.uses) === "actions/setup-node");
  const requested = setup?.with?.["node-version"];
  const major = /^(\d+)/.exec(String(requested ?? ""))?.[1];
  if (major && IMAGES.node[major]) return { image: IMAGES.node[major], note: `setup-node ${requested} → ${IMAGES.node[major].split("@")[0]}` };
  const fallback = IMAGES.node[IMAGES.defaultNodeMajor];
  const why = requested ? `setup-node ${requested} is not in the grader's pin table` : "the job names no Node.js version (the runner's preinstalled one)";
  return { image: fallback, note: `${why}; used ${fallback.split("@")[0]}` };
}

const BUILTIN_ACTIONS = {
  "actions/checkout": "a fresh copy of the repository files stands in for the checkout",
  "actions/setup-node": "the job runs in the matching node image",
  "actions/cache": "caching changes speed, not results",
};

/**
 * Plans one job. Nothing runs here: the plan says, step by step, what the
 * runner will execute and why anything is left out.
 */
export function planJob({ jobId, job, workflowEnv = {}, emulate = {} }) {
  const plan = { jobId, name: job?.name ?? jobId, runnable: true, reason: null, image: null, imageNote: null, services: [], steps: [], env: {}, defaults: {} };
  if (!job || typeof job !== "object") return { ...plan, runnable: false, reason: "empty job" };
  if (job.uses) return { ...plan, runnable: false, reason: `calls the reusable workflow ${job.uses}` };
  const runsOn = [].concat(job["runs-on"] ?? []).map(String);
  if (!runsOn.some((label) => /ubuntu|linux/i.test(label))) return { ...plan, runnable: false, reason: `runs on ${runsOn.join(", ") || "an unknown runner"}` };
  if (job.strategy?.matrix) return { ...plan, runnable: false, reason: "matrix jobs are not emulated" };

  const steps = Array.isArray(job.steps) ? job.steps : [];
  const containerImage = typeof job.container === "string" ? job.container : job.container?.image;
  if (containerImage) {
    plan.image = containerImage;
    plan.imageNote = "the job's own container image";
  } else {
    const chosen = nodeImageFor(steps);
    plan.image = chosen.image;
    plan.imageNote = chosen.note;
  }
  plan.if = job.if;
  plan.env = { ...workflowEnv, ...(job.env ?? {}) };
  plan.defaults = { shell: job.defaults?.run?.shell, workingDirectory: job.defaults?.run?.["working-directory"] };

  for (const [name, service] of Object.entries(job.services ?? {})) {
    const image = typeof service === "string" ? service : service?.image;
    plan.services.push({ name, image, env: service?.env ?? {}, options: splitShellWords(service?.options ?? "") });
  }

  steps.forEach((step, index) => {
    const label = step.name ?? (step.uses ? `uses ${step.uses}` : String(step.run ?? "").split("\n")[0].slice(0, 60));
    const base = { index: index + 1, name: label, if: step.if, env: step.env ?? {}, workingDirectory: step["working-directory"], shell: step.shell };
    const raw = JSON.stringify(step);
    if (step.uses && actionName(step.uses) === "gitleaks/gitleaks-action") {
      plan.steps.push({ ...base, action: "skip", reason: "the secret scan is check 5 (gitleaks dir); the action itself needs GITHUB_TOKEN" });
      return;
    }
    if (/\bsecrets\./.test(raw) && !(step.uses && BUILTIN_ACTIONS[actionName(step.uses)])) {
      plan.steps.push({ ...base, action: "skip", reason: "needs repository secrets" });
      return;
    }
    if (step.run !== undefined) {
      if (/\bpraxiflow\b/.test(String(step.run))) {
        plan.steps.push({ ...base, action: "skip", reason: "runs a Praxis tool; the grader never runs Praxis's own checks" });
        return;
      }
      plan.steps.push({ ...base, action: "run", commands: [String(step.run)] });
      return;
    }
    if (step.uses) {
      const name = actionName(step.uses);
      if (BUILTIN_ACTIONS[name]) {
        plan.steps.push({ ...base, action: "builtin", reason: BUILTIN_ACTIONS[name] });
        return;
      }
      const stand = emulate[name];
      if (stand) {
        plan.steps.push({ ...base, action: "run", commands: stand.commands, emulated: stand.note ?? `stand-in for ${name}` });
        return;
      }
      plan.steps.push({ ...base, action: "skip", reason: `action ${name} is not emulated` });
      return;
    }
    plan.steps.push({ ...base, action: "skip", reason: "neither run nor uses" });
  });
  return plan;
}
