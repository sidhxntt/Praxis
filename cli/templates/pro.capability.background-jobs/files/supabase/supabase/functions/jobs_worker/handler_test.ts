import { assert, assertEquals } from "@std/assert";
import { createLogger } from "../_shared/observability.ts";
import { type ClaimedJob, handleJobsWorker, type JobQueue, type JobsWorkerDeps } from "./handler.ts";
import { createServer } from "./index.ts";

const SERVICE_KEY = "test-service-role-key-0123456789";
const URL_ = "http://localhost/functions/v1/jobs_worker";

function memoryQueue(jobs: ClaimedJob[]): JobQueue & { finished: Array<[number, string]> } {
  const finished: Array<[number, string]> = [];
  return {
    finished,
    claim: (limit) => Promise.resolve(jobs.splice(0, limit)),
    finish: (id, outcome) => {
      finished.push([id, outcome]);
      return Promise.resolve();
    },
  };
}

function setup(jobs: ClaimedJob[], overrides: Partial<JobsWorkerDeps> = {}) {
  const lines: string[] = [];
  const ran: string[] = [];
  const queue = memoryQueue(jobs);
  const deps: JobsWorkerDeps = {
    authenticate: () => Promise.resolve(null),
    queue,
    jobs: {
      ping: (payload) => {
        ran.push(`ping:${JSON.stringify(payload)}`);
        return Promise.resolve();
      },
      fails: () => Promise.reject(new Error("provider down")),
    },
    context: {},
    maxBodyBytes: 1024,
    logger: createLogger({ fn: "jobs_worker", requestId: "req-test-0001", sink: (line) => lines.push(line) }),
    ...overrides,
  };
  return { deps, lines, ran, queue };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test("a dry run claims nothing", async () => {
  const { deps, queue } = setup([{ id: 1, attempts: 1, name: "ping", payload: {} }]);
  const response = await handleJobsWorker(post({}), deps);
  assertEquals(await response.json(), { dryRun: true, processed: 0, failed: 0 });
  assertEquals(queue.finished, []);
});

Deno.test("jobs run by name and are finished: done, retry, then dead", async () => {
  const { deps, queue, ran } = setup([
    { id: 1, attempts: 1, name: "ping", payload: { n: 1 } },
    { id: 2, attempts: 1, name: "fails", payload: {} },
    { id: 3, attempts: 5, name: "fails", payload: {} },
    { id: 4, attempts: 1, name: "unknown", payload: {} },
  ]);
  const response = await handleJobsWorker(post({ dryRun: false }), deps);
  assertEquals(await response.json(), { dryRun: false, processed: 1, failed: 3 });
  assertEquals(ran, ['ping:{"n":1}']);
  assertEquals(queue.finished, [[1, "done"], [2, "retry"], [3, "dead"], [4, "dead"]]);
});

Deno.test("the body is validated and only POST is accepted", async () => {
  const { deps } = setup([]);
  assertEquals((await handleJobsWorker(post({ limit: 1000 }), deps)).status, 422);
  assertEquals((await handleJobsWorker(new Request(URL_), deps)).status, 405);
});

Deno.test("a configured server accepts only the service-role key", async () => {
  const env = new Map([["SUPABASE_URL", "http://127.0.0.1:1"], ["SUPABASE_ANON_KEY", "anon"], [
    "SUPABASE_SERVICE_ROLE_KEY",
    SERVICE_KEY,
  ]]);
  const serve = createServer(env, { sink: () => {}, queue: memoryQueue([]) });
  const refused = await serve(post({ dryRun: false }, { authorization: "Bearer anon" }));
  assertEquals(refused.status, 401);
  await refused.body?.cancel();
  const accepted = await serve(post({ dryRun: false }, { authorization: `Bearer ${SERVICE_KEY}` }));
  assertEquals(accepted.status, 200);
  assert((await accepted.json()).processed === 0);
});
