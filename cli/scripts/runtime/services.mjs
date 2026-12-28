// Backing services for runtime verification.
//
// A service is "external" when PRAXIS_RUNTIME_<NAME>=host:port is set (for
// example a GitHub Actions service container); otherwise it is started here
// with `docker run` on a free loopback port and removed afterwards. An external
// service that is a disposable container can also be named with
// PRAXIS_RUNTIME_<NAME>_CONTAINER=<id> (the workflow passes job.services.<name>.id):
// the harness may then stop and start it for the specs that check behaviour
// while it is down, and resets it per target where the service keeps state
// (Redis is flushed), so every target starts as clean as a container of its own.
// Without the id an external service is never stopped or reset. Every
// PostgreSQL service uses the credentials app/app and the database app, the
// same values the generated Compose files use.

import { capture, freePort, log, request, run, sleep, tcpOpen } from "./lib.mjs";

export const SERVICE_IMAGES = {
  postgres: "postgres:16-alpine",
  mongo: "mongo:8",
  redis: "redis:7-alpine",
  memcached: "memcached:1.6-alpine",
  elasticsearch: "docker.elastic.co/elasticsearch/elasticsearch:9.5.0",
  kafka: "docker.redpanda.com/redpandadata/redpanda:v25.3.6",
  smtp: "axllent/mailpit:v1.27.8",
  // MinIO images can no longer be pulled anonymously, so the harness uses
  // another S3-compatible server. The generated code only needs an S3 endpoint.
  s3: "versity/versitygw:v1.12.0",
  // A fake Sentry DSN endpoint for the sentry capability spec: it records every
  // envelope (decompressed) and lists them at GET /envelopes. Nothing leaves the machine.
  sentry: "node:24.24.0-alpine",
};

export const S3_CREDENTIALS = { accessKey: "praxis-runtime", secretKey: "praxis-runtime-secret", bucket: "praxis" };

const READY_TIMEOUT = 180_000;

/** The DSN receiver the sentry service runs: POST /api/<project>/envelope/ is recorded, GET /envelopes lists them. */
export const SENTRY_RECEIVER = [
  'const http = require("node:http"), zlib = require("node:zlib");',
  "const envelopes = [];",
  "http.createServer((request, response) => {",
  "  const chunks = [];",
  "  request.on(\"data\", (chunk) => chunks.push(chunk));",
  "  request.on(\"end\", () => {",
  "    response.setHeader(\"content-type\", \"application/json\");",
  "    if (request.method === \"GET\" && request.url === \"/health\") return response.end(\"{}\");",
  "    if (request.method === \"GET\" && request.url === \"/envelopes\") return response.end(JSON.stringify({ envelopes }));",
  "    let body = Buffer.concat(chunks);",
  "    const encoding = String(request.headers[\"content-encoding\"] ?? \"\").toLowerCase();",
  "    try {",
  "      if (encoding === \"gzip\") body = zlib.gunzipSync(body);",
  "      else if (encoding === \"br\") body = zlib.brotliDecompressSync(body);",
  "      else if (encoding === \"deflate\") body = zlib.inflateSync(body);",
  "    } catch {}",
  "    envelopes.push({ path: request.url, body: body.toString(\"utf8\") });",
  "    response.end(JSON.stringify({ id: \"00000000000000000000000000000000\" }));",
  "  });",
  "}).listen(9000);",
].join("\n");

/** Container names start with this, so parallel runs and other tools can tell them apart (PRAXIS_RUNTIME_LABEL). */
export function runtimeLabel(label = "praxis-runtime") {
  const prefix = process.env.PRAXIS_RUNTIME_LABEL;
  return prefix ? `praxis-${prefix}-${label.replace(/^praxis-/, "")}` : label;
}

/** PRAXIS_RUNTIME_<NAME>[_<EXTRA>]=host:port, for a service that is already running. */
/** PRAXIS_RUNTIME_<NAME>_CONTAINER: the container behind an external service, which the harness may stop, start and reset. */
export function externalContainer(name) {
  const value = process.env[`PRAXIS_RUNTIME_${name.toUpperCase()}_CONTAINER`]?.trim();
  return value || undefined;
}

export function externalAddress(name, extra) {
  const variable = `PRAXIS_RUNTIME_${name.toUpperCase()}${extra ? `_${extra.toUpperCase()}` : ""}`;
  const value = process.env[variable];
  if (!value) return undefined;
  const match = value.match(/^([^:]+):(\d+)$/);
  if (!match) throw new Error(`${variable} must be host:port, got "${value}"`);
  return { host: match[1], port: Number(match[2]) };
}

async function until(label, check, timeout = READY_TIMEOUT) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(1_000);
  }
  throw new Error(`${label} was not ready within ${timeout / 1000}s`);
}

const definitions = {
  postgres: {
    containerPort: 5432,
    args: ["-e", "POSTGRES_USER=app", "-e", "POSTGRES_PASSWORD=app", "-e", "POSTGRES_DB=app"],
    // The entrypoint's first, temporary server listens on the socket only, so a
    // TCP pg_isready succeeds only once the real server is up.
    ready: (container) => async () => (await capture("docker", ["exec", container, "pg_isready", "-h", "127.0.0.1", "-U", "app", "-d", "app"])).code === 0,
  },
  mongo: {
    containerPort: 27017,
    command: ["--replSet", "rs0", "--bind_ip_all"],
    // Prisma needs a replica set. Clients connect with directConnection=true, so
    // the member's advertised host does not have to be reachable from outside.
    ready: (container) => async () => {
      const script = "try { rs.status().ok } catch (error) { rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'localhost:27017' }] }) } db.hello().isWritablePrimary ? 'primary' : 'waiting'";
      const result = await capture("docker", ["exec", container, "mongosh", "--quiet", "--eval", script]);
      return result.code === 0 && result.output.trim().endsWith("primary");
    },
  },
  redis: {
    containerPort: 6379,
    ready: (container) => async () => (await capture("docker", ["exec", container, "redis-cli", "ping"])).output.includes("PONG"),
    // A shared container keeps the previous target's keys: rate-limit counters
    // (the next target's register calls answered 429), queues and cache entries.
    reset: async (container) => {
      const result = await capture("docker", ["exec", container, "redis-cli", "FLUSHALL"]);
      if (!result.output.includes("OK")) throw new Error(`redis-cli FLUSHALL in ${container} failed\n${result.output}`);
    },
  },
  memcached: {
    containerPort: 11211,
    ready: (_container, address) => () => tcpOpen(address.host, address.port),
  },
  elasticsearch: {
    containerPort: 9200,
    readyTimeout: 300_000,
    args: ["-e", "discovery.type=single-node", "-e", "xpack.security.enabled=false", "-e", "ES_JAVA_OPTS=-Xms512m -Xmx512m"],
    ready: (_container, address) => async () => {
      const response = await request(`http://${address.host}:${address.port}/_cluster/health`);
      return response.status === 200 && ["green", "yellow"].includes(response.json?.status);
    },
  },
  kafka: {
    // Redpanda advertises the address clients must use, so the host port and the
    // container port are the same free port.
    samePort: true,
    command: (port) => [
      "redpanda", "start", "--mode", "dev-container", "--smp", "1", "--memory", "1G", "--reserve-memory", "0M",
      "--node-id", "0", "--kafka-addr", `external://0.0.0.0:${port}`, "--advertise-kafka-addr", `external://127.0.0.1:${port}`,
    ],
    ready: (container) => async () => /Healthy:\s+true/.test((await capture("docker", ["exec", container, "rpk", "cluster", "health"])).output),
  },
  smtp: {
    containerPort: 1025,
    // Mailpit's HTTP API, where the email probe looks for the message it queued.
    extraPorts: { http: 8025 },
    ready: (_container, address) => async () => (await request(`http://${address.http.host}:${address.http.port}/api/v1/info`)).status === 200,
  },
  sentry: {
    containerPort: 9000,
    entrypoint: "node",
    command: ["-e", SENTRY_RECEIVER],
    ready: (_container, address) => async () => (await request(`http://${address.host}:${address.port}/health`)).status === 200,
  },
  s3: {
    containerPort: 7070,
    entrypoint: "sh",
    command: ["-c", `mkdir -p /data/${S3_CREDENTIALS.bucket} && exec versitygw --port :7070 --health /health posix /data`],
    args: ["-e", `ROOT_ACCESS_KEY=${S3_CREDENTIALS.accessKey}`, "-e", `ROOT_SECRET_KEY=${S3_CREDENTIALS.secretKey}`],
    ready: (_container, address) => async () => (await request(`http://${address.host}:${address.port}/health`)).status === 200,
  },
};

export const SERVICE_NAMES = Object.keys(definitions);

/**
 * Starts (or adopts) the named services. Returns their addresses, a stop()
 * that removes every container this call started, and control(name, "stop" |
 * "start") for the specs that check behaviour while a service is down.
 */
export async function startServices(names, { label = "praxis-runtime" } = {}) {
  label = runtimeLabel(label);
  const started = [];
  const addresses = {};
  const containers = {};
  // Adopted containers a spec stopped and did not start again: stop() starts them,
  // so the next target in the same job does not find its service down.
  const adoptedDown = new Set();
  const control = async (name, action) => {
    const container = containers[name];
    if (!container) {
      throw new Error(
        `${name} was not started by the harness (PRAXIS_RUNTIME_${name.toUpperCase()} is set), so it cannot be ${action === "stop" ? "stopped" : "started"}; ` +
        `set PRAXIS_RUNTIME_${name.toUpperCase()}_CONTAINER to its container id if the harness may stop it`,
      );
    }
    await run("docker", [action, container], { quiet: true, timeout: 120_000 });
    if (!started.includes(container)) {
      if (action === "stop") adoptedDown.add(name);
      else adoptedDown.delete(name);
    }
    if (action === "start") await until(name, definitions[name].ready(container, addresses[name]), definitions[name].readyTimeout);
  };
  const stop = async () => {
    for (const name of adoptedDown) {
      const result = await capture("docker", ["start", containers[name]], { timeout: 120_000 });
      if (result.code !== 0) process.stderr.write(`could not start ${containers[name]} (${name}) again\n${result.output}\n`);
    }
    adoptedDown.clear();
    for (const container of started.reverse()) {
      const result = await capture("docker", ["rm", "-f", "-v", container], { timeout: 300_000 });
      if (result.code !== 0) process.stderr.write(`could not remove ${container}; remove it with: docker rm -f -v ${container}\n${result.output}\n`);
    }
  };
  try {
    for (const name of names) {
      const definition = definitions[name];
      if (!definition) throw new Error(`unknown service "${name}"`);
      const external = externalAddress(name);
      if (external) {
        log(`service ${name}: external at ${external.host}:${external.port}`);
        for (const extra of Object.keys(definition.extraPorts ?? {})) {
          const address = externalAddress(name, extra);
          if (address) external[extra] = address;
        }
        addresses[name] = external;
        if (name === "mongo") throw new Error("mongo must be started by the harness: it needs a replica set");
        await until(`${name} at ${external.host}:${external.port}`, () => tcpOpen(external.host, external.port));
        const container = externalContainer(name);
        if (container) {
          // Adopted, not started: control() may stop and start it, stop() leaves it.
          containers[name] = container;
          if (definition.reset) {
            await definition.reset(container);
            log(`service ${name}: container ${container} reset for this target`);
          }
        }
        continue;
      }
      const port = await freePort();
      const container = `${label}-${name}-${process.pid}-${port}`.replace(/[^a-zA-Z0-9_.-]/g, "-");
      const containerPort = definition.samePort ? port : definition.containerPort;
      const command = typeof definition.command === "function" ? definition.command(port) : definition.command ?? [];
      const address = { host: "127.0.0.1", port };
      const published = ["-p", `127.0.0.1:${port}:${containerPort}`];
      for (const [extra, extraPort] of Object.entries(definition.extraPorts ?? {})) {
        address[extra] = { host: "127.0.0.1", port: await freePort() };
        published.push("-p", `127.0.0.1:${address[extra].port}:${extraPort}`);
      }
      const args = [
        // No --rm: a spec may stop and start the container; stop() removes it.
        "run", "-d", "--name", container, "--label", "praxis-runtime=1",
        ...published,
        ...(definition.entrypoint ? ["--entrypoint", definition.entrypoint] : []),
        ...(definition.args ?? []),
        SERVICE_IMAGES[name],
        ...command,
      ];
      await run("docker", args, { quiet: true, timeout: 10 * 60_000 });
      started.push(container);
      containers[name] = container;
      addresses[name] = address;
      log(`service ${name}: started ${SERVICE_IMAGES[name]} as ${container} on ${address.host}:${port}`);
      await until(name, definition.ready(container, address), definition.readyTimeout);
      log(`service ${name}: ready`);
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { addresses, containers, stop, control };
}
