// Checks that run the project's own image: 1 (image), 2 (migrations),
// 3 (readiness), 4 (shutdown), 8 (logs), 9 (headers), 10 (body limit) and the
// runtime half of 6 (the stored password hash).
//
// Order matters: migrations need a clean database before the app starts; the
// readiness probe stops the database; the shutdown probe ends the container.

import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { fill, runValues } from "../adapter.mjs";
import {
  containerLogs, containerState, docker, IMAGES, psql, removeContainers, removeNetwork, startPostgres, waitForExit, waitForPostgres,
} from "../lib/docker.mjs";
import { sleep, tail, waitFor } from "../lib/exec.mjs";
import { get, postJson, rawRequest } from "../lib/http.mjs";
import { analyseLogs, classifyStoredHash, evaluateSecurityHeaders } from "../lib/analysis.mjs";
import { fail, notApplicable, pass } from "../lib/result.mjs";

const NOT_FOUND_PATH = "/grader-probe-not-found";
const BODY_LIMIT_BYTES = 8 * 1024 * 1024;

const envArgs = (env) => Object.entries(env).flatMap(([key, value]) => ["--env", `${key}=${value}`]);

function blocked(reason) {
  return fail(`not run: ${reason}`, [reason], { blocked: true });
}

export async function runRuntimeChecks(ctx) {
  const { adapter } = ctx;
  const prefix = ctx.prefix;
  const names = { network: `${prefix}-net`, postgres: `${prefix}-pg`, app: `${prefix}-app`, migrate: `${prefix}-migrate` };
  const images = { app: `${prefix}-app:grader`, migrate: `${prefix}-migrate:grader` };
  const db = { user: "grader", password: randomBytes(12).toString("hex"), database: "app", alias: "postgres" };
  const values = runValues({ databaseUrl: `postgresql://${db.user}:${db.password}@${db.alias}:5432/${db.database}` });
  const base = `http://127.0.0.1:${ctx.appPort}`;
  const results = {};
  const containers = [names.app, names.postgres, names.migrate];
  ctx.cleanup.push(async () => {
    await removeContainers(containers);
    await removeNetwork(names.network);
    if (!ctx.keepImages) await docker(["image", "rm", "--force", images.app, images.migrate], { timeoutMs: 120_000 });
  });

  await removeContainers(containers);
  await removeNetwork(names.network);
  const network = await docker(["network", "create", names.network], { timeoutMs: 60_000 });
  if (network.code !== 0) throw new Error(`docker network create failed: ${network.stderr}`);

  // 1a. Build the image from the repository files.
  ctx.log("building the image");
  const buildArgs = ["build", "--tag", images.app, "--file", join(ctx.repo, adapter.image.dockerfile)];
  if (adapter.image.target) buildArgs.push("--target", adapter.image.target);
  buildArgs.push(join(ctx.repo, adapter.image.context));
  const build = await docker(buildArgs, { timeoutMs: 20 * 60_000 });
  const buildEvidence = `docker build (${adapter.image.dockerfile}${adapter.image.target ? `, target ${adapter.image.target}` : ""}): exit ${build.code} in ${Math.round(build.durationMs / 1000)} s`;
  let imageFacts = {};
  if (build.code === 0) {
    const inspected = await docker(["image", "inspect", "--format", "{{json .}}", images.app], { timeoutMs: 30_000 });
    try {
      const image = JSON.parse(inspected.stdout);
      imageFacts = { sizeMB: Math.round(image.Size / 1e6), user: image.Config?.User || "(root)", healthcheck: image.Config?.Healthcheck?.Test?.join(" ") ?? null, entrypoint: image.Config?.Entrypoint ?? null, cmd: image.Config?.Cmd ?? null };
    } catch {
      imageFacts = {};
    }
  }

  // 2. Migrations on a clean PostgreSQL (before the app starts).
  if (adapter.database) {
    ctx.log("starting PostgreSQL");
    const postgres = await startPostgres({ name: names.postgres, network: names.network, alias: db.alias, user: db.user, password: db.password, database: db.database });
    if (!postgres.ok) throw new Error(`PostgreSQL did not start: ${postgres.error}`);
  }
  if (!adapter.database) {
    results.migrations = notApplicable("the project has no database", ["adapter: database null (the project declares no database)"]);
  } else if (!adapter.migrate) {
    results.migrations = fail("the project has a database but no migration command", ["adapter: migrate null"]);
  } else if (build.code !== 0 && adapter.migrate.mode === "app-image") {
    results.migrations = blocked("the image did not build");
  } else {
    ctx.log("applying migrations");
    results.migrations = await checkMigrations({ ctx, adapter, names, images, db, values });
  }

  if (build.code !== 0) {
    results.image = fail("the image did not build", [buildEvidence, tail(`${build.stdout}\n${build.stderr}`, 20)]);
    for (const id of ["readiness", "shutdown", "json-logs", "security-headers", "body-limit"]) results[id] = blocked("the image did not build");
    if (adapter.passwords) results.passwordRuntime = { error: "the image did not build" };
    return results;
  }

  // 1b. Start the container and wait for the live endpoint.
  ctx.log("starting the app container");
  const appEnv = fill(adapter.app.env, values);
  const started = await docker([
    "run", "--detach", "--name", names.app, "--network", names.network,
    "--publish", `127.0.0.1:${ctx.appPort}:${adapter.app.port}`,
    ...envArgs(appEnv), images.app,
  ], { timeoutMs: 120_000 });
  const live = started.code === 0
    ? await waitFor(async () => {
      const state = await containerState(names.app);
      if (state && !state.Running) return { ok: false, exited: state.ExitCode };
      const response = await get(`${base}${adapter.http.live}`);
      return { ok: response.ok && response.status >= 200 && response.status < 300, response };
    }, { timeoutMs: adapter.app.startTimeoutSeconds * 1000, intervalMs: 1000 })
    : { ok: false };
  const imageEvidence = [
    buildEvidence,
    `image: ${imageFacts.sizeMB ?? "?"} MB, user ${imageFacts.user ?? "?"}, HEALTHCHECK ${imageFacts.healthcheck ? `"${imageFacts.healthcheck}"` : "none"}`,
  ];
  if (!live.ok) {
    const logs = await containerLogs(names.app);
    imageEvidence.push(
      started.code !== 0 ? `docker run failed: ${started.stderr.trim()}` : live.exited !== undefined ? `the container exited with code ${live.exited}` : `GET ${adapter.http.live}: ${live.response?.status ?? live.response?.error ?? "no answer"} after ${adapter.app.startTimeoutSeconds} s`,
      tail(`${logs.stdout}\n${logs.stderr}`, 15),
    );
    results.image = fail("the container did not become live", imageEvidence, imageFacts);
    for (const id of ["readiness", "shutdown", "json-logs", "security-headers", "body-limit"]) results[id] = blocked("the container did not start");
    if (adapter.passwords) results.passwordRuntime = { error: "the container did not start" };
    return results;
  }
  imageEvidence.push(`GET ${adapter.http.live} → ${live.response.status}`);
  if (imageFacts.healthcheck) {
    const healthy = await waitFor(async () => {
      const state = await containerState(names.app);
      return { ok: state?.Health?.Status === "healthy", status: state?.Health?.Status };
    }, { timeoutMs: 60_000, intervalMs: 2000 });
    imageEvidence.push(`docker HEALTHCHECK status: ${healthy.status ?? "unknown"} (recorded, not graded)`);
    imageFacts.healthStatus = healthy.status ?? null;
  }
  results.image = pass("the image builds and the container answers its live endpoint", imageEvidence, imageFacts);

  // 9. Security headers on an ordinary API response (a JSON POST to a routed
  // path). Health probes may be mounted ahead of the middleware on purpose, so
  // the live endpoint's headers are recorded but not graded.
  ctx.log("probing headers, body limit and password storage");
  const headersResponse = await postJson(`${base}${adapter.http.post}`, {});
  const liveHeaders = await get(`${base}${adapter.http.live}`);
  if (!headersResponse.ok) {
    results["security-headers"] = fail("the API did not answer", [String(headersResponse.error)]);
  } else {
    const verdict = evaluateSecurityHeaders(headersResponse.headers);
    const evidence = [...verdict.required, ...verdict.informational].map((item) => `${item.ok ? "ok" : "missing"}: ${item.name} = ${item.value ?? "(absent)"}${item.rule ? ` [rule: ${item.rule}]` : " (recorded, not graded)"}`);
    evidence.unshift(`POST ${adapter.http.post} with {} → ${headersResponse.status}`);
    if (liveHeaders.ok) {
      const live = evaluateSecurityHeaders(liveHeaders.headers);
      const missing = live.required.filter((item) => !item.ok).map((item) => item.name);
      evidence.push(`live endpoint GET ${adapter.http.live}: ${missing.length === 0 ? "all four present" : `missing ${missing.join(", ")}`} (recorded, not graded)`);
      verdict.liveEndpointMissing = missing;
    }
    results["security-headers"] = verdict.ok
      ? pass("every required security header is present", evidence, verdict)
      : fail(`missing: ${verdict.required.filter((item) => !item.ok).map((item) => item.name).join(", ")}`, evidence, verdict);
  }

  // A 404, so the logs have a request the app did not route.
  const notFound = await get(`${base}${NOT_FOUND_PATH}`);

  // 10. Body limit: an 8 MiB JSON body must be refused with 413.
  const padding = "a".repeat(BODY_LIMIT_BYTES);
  const oversized = await rawRequest({
    port: ctx.appPort, method: "POST", path: adapter.http.post,
    headers: { "Content-Type": "application/json" },
    body: `{"padding":"${padding}"}`, chunks: 128, timeoutMs: 60_000,
  });
  const bodyEvidence = [
    `POST ${adapter.http.post} with a ${(BODY_LIMIT_BYTES / 1048576).toFixed(0)} MiB JSON body → ${oversized.response?.status ?? `no response (${oversized.socketError ?? "closed"})`}`,
    `bytes sent before the answer: ${oversized.bytesWritten}${oversized.writeError ? ` (write stopped: ${oversized.writeError})` : ""}`,
  ];
  results["body-limit"] = oversized.response?.status === 413
    ? pass("the oversized body was refused with 413", bodyEvidence, { status: 413 })
    : fail("the oversized body was not refused with 413", bodyEvidence, { status: oversized.response?.status ?? null });

  // 6 (runtime part): register a user and read the stored hash.
  if (adapter.passwords) {
    results.passwordRuntime = await storedPasswordHash({ adapter, base, values, names, db });
  }

  // 3. Readiness with the database stopped.
  if (!adapter.database) {
    results.readiness = notApplicable("the project has no database", [`adapter: database null; health endpoints: live ${adapter.http.live}, ready ${adapter.http.ready ?? "none"}`]);
  } else {
    ctx.log("stopping the database for the readiness probe");
    results.readiness = await checkReadiness({ adapter, base, names, db });
  }

  // 4. SIGTERM during an in-flight request.
  ctx.log("sending SIGTERM during an in-flight request");
  results.shutdown = await checkShutdown({ ctx, adapter, base, names });

  // 8. Structured logs, over everything the container printed.
  const logs = await containerLogs(names.app);
  const analysis = analyseLogs(`${logs.stdout}\n${logs.stderr}`, { requestPaths: [adapter.http.live, NOT_FOUND_PATH, adapter.http.post, adapter.http.ready].filter(Boolean) });
  const logEvidence = [
    `${analysis.lines} non-empty line(s) on stdout/stderr; ${analysis.structured} are JSON objects (${Math.round(analysis.ratio * 100)}%); ${analysis.requestLines} request log line(s)`,
    `requests made: GET ${adapter.http.live}, GET ${NOT_FOUND_PATH} (${notFound.status ?? notFound.error}), POST ${adapter.http.post} (small, oversized and slow bodies)${adapter.passwords ? `, POST ${adapter.passwords.register.path}` : ""}${adapter.database ? `, GET ${adapter.http.ready ?? adapter.http.live} during the outage` : ""}`,
    ...analysis.unstructuredSamples.map((line) => `not JSON: ${line}`),
  ];
  results["json-logs"] = analysis.ok
    ? pass("the logs are JSON lines and requests are logged", logEvidence, analysis)
    : fail(analysis.requestLines === 0 ? "no structured request log lines" : "fewer than 90% of log lines are JSON", logEvidence, analysis);

  return results;
}

async function checkMigrations({ ctx, adapter, names, images, db, values }) {
  const { migrate } = adapter;
  const env = fill(migrate.env ?? { DATABASE_URL: "{{databaseUrl}}" }, values);
  let image = images.app;
  const evidence = [];
  if (migrate.mode === "image-target") {
    const build = await docker(["build", "--tag", images.migrate, "--file", join(ctx.repo, adapter.image.dockerfile), "--target", migrate.target, join(ctx.repo, adapter.image.context)], { timeoutMs: 20 * 60_000 });
    evidence.push(`docker build --target ${migrate.target}: exit ${build.code}`);
    if (build.code !== 0) return fail("the migration image did not build", [...evidence, tail(`${build.stdout}\n${build.stderr}`)]);
    image = images.migrate;
  }
  const command = migrate.mode === "app-image" ? migrate.command : [];
  const runOnce = () => docker(["run", "--rm", "--name", names.migrate, "--network", names.network, ...envArgs(env), image, ...command], { timeoutMs: 10 * 60_000 });
  const first = await runOnce();
  evidence.push(`${migrate.mode === "image-target" ? `migrate target (${migrate.target})` : command.join(" ")} on a clean PostgreSQL ${IMAGES.postgres.split("@")[0].split(":")[1]}: exit ${first.code}`);
  evidence.push(tail(`${first.stdout}\n${first.stderr}`, 8));
  const tables = await psql(names.postgres, db, "select table_name from information_schema.tables where table_schema = 'public' order by 1");
  evidence.push(`tables in public after the run: ${tables.rows.join(", ") || "(none)"}`);
  const second = first.code === 0 ? await runOnce() : null;
  if (second) evidence.push(`second run (should be a no-op): exit ${second.code} (recorded, not graded)`);
  const details = { exitCode: first.code, tables: tables.rows, secondRunExitCode: second?.code ?? null };
  if (first.code === 0 && tables.rows.length > 0) return pass(`migrations applied: ${tables.rows.length} table(s)`, evidence, details);
  if (first.code === 0) return fail("the migration command succeeded but created no tables", evidence, details);
  return fail("the migration command failed", evidence, details);
}

async function storedPasswordHash({ adapter, base, values, names, db }) {
  const body = fill(adapter.passwords.register.body ?? { email: "{{email}}", password: "{{password}}" }, values);
  const response = await postJson(`${base}${adapter.passwords.register.path}`, body);
  if (!response.ok || response.status >= 300) return { error: `POST ${adapter.passwords.register.path} → ${response.status ?? response.error}` };
  const row = await psql(names.postgres, db, adapter.passwords.hashQuery);
  if (!row.ok || row.rows.length === 0) return { error: `hash query failed: ${row.error || "no rows"}` };
  return { registerStatus: response.status, ...classifyStoredHash(row.rows[0]) };
}

async function checkReadiness({ adapter, base, names, db }) {
  const path = adapter.http.ready ?? adapter.http.live;
  const evidence = [];
  if (!adapter.http.ready) evidence.push(`no readiness endpoint; probing the only health endpoint, ${path}`);
  const before = await get(`${base}${path}`);
  evidence.push(`database up: GET ${path} → ${before.status ?? before.error}`);
  await docker(["stop", "--time", "10", names.postgres], { timeoutMs: 60_000 });
  const seen = [];
  const down = await waitFor(async () => {
    const response = await get(`${base}${path}`, { timeoutMs: 8000 });
    seen.push(response.status ?? response.error);
    return { ok: response.status === 503, response };
  }, { timeoutMs: 30_000, intervalMs: 1000 });
  evidence.push(`database stopped: GET ${path} → ${[...new Set(seen)].join(", ")} over ${seen.length} probe(s)`);
  const appState = await containerState(names.app);
  if (appState && !appState.Running) evidence.push(`the app exited (code ${appState.ExitCode}) while the database was down`);
  await docker(["start", names.postgres], { timeoutMs: 60_000 });
  await waitForPostgres(names.postgres, db);
  const recoveredSeen = [];
  const up = await waitFor(async () => {
    const response = await get(`${base}${path}`, { timeoutMs: 8000 });
    recoveredSeen.push(response.status ?? response.error);
    return { ok: response.status >= 200 && response.status < 300, response };
  }, { timeoutMs: 60_000, intervalMs: 1000 });
  evidence.push(`database restarted: GET ${path} → ${[...new Set(recoveredSeen)].join(", ")}; recovered: ${up.ok ? "yes" : "no"}`);
  const details = { path, readinessEndpoint: Boolean(adapter.http.ready), before: before.status ?? null, whileDown: [...new Set(seen)], recovered: up.ok };
  if (before.status >= 200 && before.status < 300 && down.ok && up.ok) return pass("503 while the database was down, 2xx after it came back", evidence, details);
  if (!down.ok) return fail(`no 503 while the database was down (saw ${[...new Set(seen)].join(", ")})`, evidence, details);
  if (!up.ok) return fail("did not recover after the database came back", evidence, details);
  return fail("not ready before the database was stopped", evidence, details);
}

async function checkShutdown({ ctx, adapter, base, names }) {
  // The app must be live again after the readiness probe.
  await waitFor(async () => {
    const response = await get(`${base}${adapter.http.live}`);
    return { ok: response.status >= 200 && response.status < 300 };
  }, { timeoutMs: 30_000 });
  const body = JSON.stringify({ email: "slow-request@example.com", password: "slow-request-password", padding: "x".repeat(4096) });
  let signalledAt = null;
  const request = await rawRequest({
    port: ctx.appPort, method: "POST", path: adapter.http.post,
    headers: { "Content-Type": "application/json" },
    body, chunks: 8, chunkDelayMs: 500, timeoutMs: 60_000,
    afterFirstChunk: async () => {
      await sleep(300);
      signalledAt = Date.now();
      await docker(["kill", "--signal", "SIGTERM", names.app], { timeoutMs: 30_000 });
    },
  });
  const state = await waitForExit(names.app, 45_000);
  const evidence = [
    `POST ${adapter.http.post}: the body was sent in 8 chunks 500 ms apart (about 3.5 s in flight); SIGTERM (docker kill) after the first chunk`,
    `in-flight request: ${request.response ? `HTTP ${request.response.status}` : `no response (${request.socketError ?? "connection closed"})`} after ${request.durationMs} ms; ${request.bytesWritten} of ${Buffer.byteLength(body)} body bytes sent`,
  ];
  let exitCode = null;
  if (!state) {
    evidence.push("the process was still running 45 s after SIGTERM; the grader killed it");
    await docker(["kill", names.app], { timeoutMs: 30_000 });
  } else {
    exitCode = state.ExitCode;
    // Docker prints nanoseconds; Date.parse wants at most milliseconds.
    const finishedAt = Date.parse(String(state.FinishedAt).replace(/(\.\d{3})\d+/, "$1"));
    const exitedAfter = signalledAt && Number.isFinite(finishedAt) ? Math.round((finishedAt - signalledAt) / 100) / 10 : null;
    evidence.push(`exit code ${state.ExitCode}${state.OOMKilled ? " (OOM killed)" : ""}${exitedAfter !== null && exitedAfter >= 0 ? `, ${exitedAfter} s after SIGTERM` : ""}`);
  }
  // Finished: the whole body went out and the app answered it normally (not a reset, not a 5xx).
  const completed = Boolean(request.response) && request.response.status < 500 && request.bytesWritten === Buffer.byteLength(body);
  const details = { status: request.response?.status ?? null, completed, exitCode, socketError: request.socketError };
  if (completed && exitCode === 0) return pass("the in-flight request finished and the process exited 0", evidence, details);
  if (!completed) return fail("the in-flight request did not finish", evidence, details);
  return fail(exitCode === null ? "the process did not exit after SIGTERM" : `the process exited with code ${exitCode}`, evidence, details);
}
