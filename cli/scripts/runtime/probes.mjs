// Functional probes for Praxis Pro capabilities.
//
// The health checks prove a generated API starts. These probes prove each
// capability's own code does its job against the real service behind it:
//
//   background-jobs  enqueue a job, see the worker finish it (and archive a bad one)
//   scheduled-jobs   the scheduler registers the example schedule
//   jwt-auth         issue or obtain tokens, use them on a protected route, rotate, revoke
//   realtime         two WebSocket clients in a room; one receives the other's broadcast
//   kafka            publish an event and consume it back
//   search           index a document and find it
//   email-tasks      a queued email arrives in Mailpit
//   object-storage   put an object, read it back (and, on Django, through a presigned URL)
//   feature-flags    an enabled and a disabled flag evaluate as configured
//   prometheus       the metrics endpoint counts the requests the API served
//
// Go probes are small programs written into the generated module (praxisprobe/<id>)
// that call the project's own packages; Django probes run through
// `manage.py shell -c`. Both print one line `PRAXIS_PROBE <json>` that the
// harness reads. Everything that can be checked over HTTP is checked over HTTP.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { request, run, sleep } from "./lib.mjs";

/** Capabilities with a functional probe, in the order the probes run. */
export const PROBED_CAPABILITIES = [
  "prometheus",
  "jwt-auth",
  "feature-flags",
  "object-storage",
  "realtime",
  "background-jobs",
  "email-tasks",
  "kafka",
  "search",
  // Last: the Django probe stops celery beat to read its schedule store.
  "scheduled-jobs",
];

/** The capabilities a CI pull request exercises: everything but Kafka and Elasticsearch. */
export const CORE_PROBE_CAPABILITIES = PROBED_CAPABILITIES.filter((capability) => !["kafka", "search"].includes(capability));

/** The probes that apply to a generated Pro project, in run order. */
export function probesFor(config) {
  if (config.projectType !== "pro-backend") return [];
  const resolved = new Set(config.pro.resolvedCapabilities);
  return PROBED_CAPABILITIES.filter((capability) => resolved.has(capability));
}

/** Where each stack serves Prometheus metrics (django_prometheus.urls is included at ""). */
export function metricsPath() {
  return "/metrics";
}

/** WebSocket URL of a realtime room for each stack. */
export function roomPath(stack, room) {
  return stack === "go-gin" ? `/ws/v1/rooms/${room}` : `/ws/v1/rooms/${room}/`;
}

/** The origin a browser frontend would connect from; allowed by both stacks' defaults. */
export const FRONTEND_ORIGIN = "http://localhost:3000";

const MARKER = "PRAXIS_PROBE ";

/** Reads the JSON a probe printed after the PRAXIS_PROBE marker. */
export function probeOutput(output) {
  const line = output.split("\n").reverse().find((candidate) => candidate.startsWith(MARKER));
  if (!line) throw new Error(`the probe printed no result line:\n${output.slice(-2000)}`);
  return JSON.parse(line.slice(MARKER.length));
}

// ---------------------------------------------------------------------------
// Go: one program per capability, built inside the generated module.

const goPrelude = (imports) => `// Written by Praxis runtime verification; not part of the generated project.
package main

import (
${imports.map((line) => `\t${line}`).join("\n")}
)

func main() {
	if err := probe(); err != nil {
		fmt.Fprintln(os.Stderr, "probe failed:", err)
		os.Exit(1)
	}
}

func report(value any) {
	encoded, _ := json.Marshal(value)
	fmt.Println("${MARKER}" + string(encoded))
}
`;

// Waits until asynq no longer holds a task (it deletes a task that succeeded) or
// fails when the task went to retry or the archive.
const goAsynqWait = `
func waitForSuccess(inspector *asynq.Inspector, queue string, id string, within time.Duration) error {
	deadline := time.Now().Add(within)
	for {
		info, err := inspector.GetTaskInfo(queue, id)
		if errors.Is(err, asynq.ErrTaskNotFound) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("inspect task %s: %w", id, err)
		}
		if info.State == asynq.TaskStateRetry || info.State == asynq.TaskStateArchived {
			return fmt.Errorf("task %s failed (%s): %s", id, info.State, info.LastErr)
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("task %s still %s after %s; is the worker running?", id, info.State, within)
		}
		time.Sleep(250 * time.Millisecond)
	}
}

func redisOption() (asynq.RedisConnOpt, error) {
	value := os.Getenv("REDIS_URL")
	if value == "" {
		value = "redis://localhost:6379/0"
	}
	return asynq.ParseRedisURI(value)
}
`;

export const GO_PROBES = {
  "background-jobs": (module) => `${goPrelude([
    '"encoding/json"', '"errors"', '"fmt"', '"os"', '"strings"', '"time"', "",
    `"${module}/internal/jobs"`, '"github.com/hibiken/asynq"',
  ])}${goAsynqWait}
func probe() error {
	option, err := redisOption()
	if err != nil {
		return err
	}
	client := asynq.NewClient(option)
	defer client.Close()
	inspector := asynq.NewInspector(option)
	defer inspector.Close()

	resource := fmt.Sprintf("runtime-probe-%d", time.Now().UnixNano())
	info, err := jobs.EnqueueExample(client, jobs.ExamplePayload{ResourceID: resource})
	if err != nil {
		return fmt.Errorf("enqueue the example job: %w", err)
	}
	if err := waitForSuccess(inspector, info.Queue, info.ID, 60*time.Second); err != nil {
		return err
	}

	// A payload the handler rejects must be archived without retries, proving the
	// worker ran the project's handler rather than merely draining the queue.
	invalid, err := jobs.NewExampleTask(jobs.ExamplePayload{})
	if err != nil {
		return err
	}
	rejected, err := client.Enqueue(invalid, asynq.MaxRetry(3))
	if err != nil {
		return fmt.Errorf("enqueue the invalid job: %w", err)
	}
	deadline := time.Now().Add(60 * time.Second)
	for {
		task, err := inspector.GetTaskInfo(rejected.Queue, rejected.ID)
		if err == nil && task.State == asynq.TaskStateArchived {
			if !strings.Contains(task.LastErr, "resource_id is required") {
				return fmt.Errorf("invalid job archived with an unexpected error: %s", task.LastErr)
			}
			_ = inspector.DeleteTask(rejected.Queue, rejected.ID)
			break
		}
		if err == nil && task.State == asynq.TaskStateRetry {
			return fmt.Errorf("invalid job was scheduled for retry instead of being archived: %s", task.LastErr)
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("invalid job was not archived within 60s (last: %v %v)", task, err)
		}
		time.Sleep(250 * time.Millisecond)
	}
	report(map[string]string{"processed": info.ID, "archived": rejected.ID})
	return nil
}
`,

  "scheduled-jobs": (module) => `${goPrelude([
    '"encoding/json"', '"fmt"', '"os"', '"time"', "",
    `"${module}/internal/jobs"`, '"github.com/hibiken/asynq"',
  ])}
func probe() error {
	value := os.Getenv("REDIS_URL")
	if value == "" {
		value = "redis://localhost:6379/0"
	}
	option, err := asynq.ParseRedisURI(value)
	if err != nil {
		return err
	}
	inspector := asynq.NewInspector(option)
	defer inspector.Close()
	deadline := time.Now().Add(60 * time.Second)
	for {
		entries, err := inspector.SchedulerEntries()
		for _, entry := range entries {
			if entry.Task.Type() == jobs.TypeExample && entry.Spec == "@every 5m" {
				report(map[string]string{"spec": entry.Spec, "type": entry.Task.Type(), "next": entry.Next.Format(time.RFC3339)})
				return nil
			}
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("the scheduler registered no %q entry within 60s (%d entries, last error %v)", jobs.TypeExample, len(entries), err)
		}
		time.Sleep(time.Second)
	}
}
`,

  // Go ships no login endpoint (that is the application's job), so the probe
  // issues a pair with the project's own code and the harness uses it over HTTP.
  "jwt-auth": (module) => `${goPrelude([
    '"encoding/json"', '"fmt"', '"os"', "",
    `"${module}/internal/auth"`,
  ])}
func probe() error {
	if err := auth.CheckConfiguration(); err != nil {
		return err
	}
	pair, err := auth.IssuePair(os.Getenv("PRAXIS_PROBE_SUBJECT"))
	if err != nil {
		return err
	}
	report(pair)
	return nil
}
`,

  "kafka": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"errors"', '"fmt"', '"os"', '"time"', "",
    `"${module}/internal/events"`,
  ])}
func probe() error {
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	client, err := events.NewClient()
	if err != nil {
		return fmt.Errorf("create the Kafka client: %w", err)
	}
	defer client.Close()
	nonce := os.Getenv("PRAXIS_PROBE_NONCE")
	if err := events.Publish(ctx, client, nonce, map[string]string{"probe": nonce}); err != nil {
		return fmt.Errorf("publish: %w", err)
	}
	found := errors.New("found")
	seen := 0
	err = events.Consume(ctx, client, func(_ context.Context, value []byte) error {
		seen++
		var payload map[string]string
		if json.Unmarshal(value, &payload) == nil && payload["probe"] == nonce {
			return found
		}
		return nil
	})
	if !errors.Is(err, found) {
		return fmt.Errorf("the published event was not consumed (%d other records, error %v)", seen, err)
	}
	report(map[string]any{"key": nonce, "recordsBefore": seen - 1})
	return nil
}
`,

  "search": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"fmt"', '"os"', '"strings"', '"time"', "",
    `"${module}/internal/search"`,
  ])}
func probe() error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	client, err := search.Open(ctx, os.Getenv("ELASTICSEARCH_URL"))
	if err != nil {
		return err
	}
	const index = "praxis-runtime-probe"
	nonce := os.Getenv("PRAXIS_PROBE_NONCE")
	document, _ := json.Marshal(map[string]string{"title": nonce})
	indexed, err := client.Index(index, strings.NewReader(string(document)),
		client.Index.WithDocumentID(nonce), client.Index.WithRefresh("true"), client.Index.WithContext(ctx))
	if err != nil {
		return fmt.Errorf("index: %w", err)
	}
	defer indexed.Body.Close()
	if indexed.IsError() {
		return fmt.Errorf("index: %s", indexed.String())
	}
	query, _ := json.Marshal(map[string]any{"query": map[string]any{"match": map[string]string{"title": nonce}}})
	found, err := client.Search(client.Search.WithIndex(index), client.Search.WithBody(strings.NewReader(string(query))), client.Search.WithContext(ctx))
	if err != nil {
		return fmt.Errorf("search: %w", err)
	}
	defer found.Body.Close()
	if found.IsError() {
		return fmt.Errorf("search: %s", found.String())
	}
	var body struct {
		Hits struct {
			Hits []struct {
				ID string \`json:"_id"\`
			} \`json:"hits"\`
		} \`json:"hits"\`
	}
	if err := json.NewDecoder(found.Body).Decode(&body); err != nil {
		return fmt.Errorf("decode the search response: %w", err)
	}
	if len(body.Hits.Hits) == 0 || body.Hits.Hits[0].ID != nonce {
		return fmt.Errorf("search for %q did not return the indexed document: %+v", nonce, body.Hits.Hits)
	}
	report(map[string]any{"index": index, "hits": len(body.Hits.Hits)})
	return nil
}
`,

  // The email is sent by the worker, exactly as an application would queue it.
  "email-tasks": (module) => `${goPrelude([
    '"encoding/json"', '"errors"', '"fmt"', '"os"', '"time"', "",
    `"${module}/internal/jobs"`, '"github.com/hibiken/asynq"',
  ])}${goAsynqWait}
func probe() error {
	option, err := redisOption()
	if err != nil {
		return err
	}
	client := asynq.NewClient(option)
	defer client.Close()
	inspector := asynq.NewInspector(option)
	defer inspector.Close()
	info, err := jobs.EnqueueEmail(client, jobs.EmailPayload{
		To: os.Getenv("PRAXIS_PROBE_RECIPIENT"), Subject: os.Getenv("PRAXIS_PROBE_SUBJECT"), Body: "Sent by Praxis runtime verification.",
	})
	if err != nil {
		return fmt.Errorf("enqueue the email: %w", err)
	}
	if err := waitForSuccess(inspector, info.Queue, info.ID, 60*time.Second); err != nil {
		return err
	}
	report(map[string]string{"task": info.ID})
	return nil
}
`,

  "object-storage": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"fmt"', '"io"', '"os"', '"strings"', '"time"', "",
    `"${module}/internal/storage"`,
    '"github.com/aws/aws-sdk-go-v2/aws"', '"github.com/aws/aws-sdk-go-v2/service/s3"',
  ])}
func probe() error {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	client, err := storage.Open(ctx, os.Getenv("S3_ENDPOINT"), os.Getenv("S3_REGION"), os.Getenv("S3_ACCESS_KEY"), os.Getenv("S3_SECRET_KEY"))
	if err != nil {
		return err
	}
	bucket := os.Getenv("S3_BUCKET")
	if err := storage.Check(ctx, client, bucket); err != nil {
		return fmt.Errorf("bucket %q: %w", bucket, err)
	}
	nonce := os.Getenv("PRAXIS_PROBE_NONCE")
	key := "runtime-probe/" + nonce + ".txt"
	body := "praxis runtime probe " + nonce
	if _, err := client.PutObject(ctx, &s3.PutObjectInput{
		Bucket: aws.String(bucket), Key: aws.String(key), Body: strings.NewReader(body), ContentType: aws.String("text/plain"),
	}); err != nil {
		return fmt.Errorf("put %s: %w", key, err)
	}
	object, err := client.GetObject(ctx, &s3.GetObjectInput{Bucket: aws.String(bucket), Key: aws.String(key)})
	if err != nil {
		return fmt.Errorf("get %s: %w", key, err)
	}
	read, err := io.ReadAll(object.Body)
	_ = object.Body.Close()
	if err != nil {
		return err
	}
	if string(read) != body {
		return fmt.Errorf("get %s returned %q, expected %q", key, read, body)
	}
	if _, err := client.DeleteObject(ctx, &s3.DeleteObjectInput{Bucket: aws.String(bucket), Key: aws.String(key)}); err != nil {
		return fmt.Errorf("delete %s: %w", key, err)
	}
	report(map[string]any{"bucket": bucket, "key": key, "bytes": len(read)})
	return nil
}
`,

  "feature-flags": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"fmt"', '"os"', "",
    `"${module}/internal/flags"`,
  ])}
func probe() error {
	if _, err := flags.Parse("not-a-flag"); err == nil {
		return fmt.Errorf("FEATURE_FLAGS=not-a-flag was accepted")
	}
	if err := os.Setenv("FEATURE_FLAGS", "runtime-probe-on=true, runtime-probe-off=false"); err != nil {
		return err
	}
	if err := flags.Configure(); err != nil {
		return err
	}
	client := flags.New()
	ctx := context.Background()
	on, err := client.Enabled(ctx, "runtime-probe-on", false, "probe-user")
	if err != nil || !on {
		return fmt.Errorf("runtime-probe-on evaluated to %v (%v), expected true", on, err)
	}
	off, err := client.Enabled(ctx, "runtime-probe-off", true, "probe-user")
	if err != nil || off {
		return fmt.Errorf("runtime-probe-off evaluated to %v (%v), expected false", off, err)
	}
	// An unknown flag falls back to the caller's default.
	unknown, _ := client.Enabled(ctx, "runtime-probe-unknown", true, "probe-user")
	if !unknown {
		return fmt.Errorf("an unknown flag ignored its fallback")
	}
	report(map[string]bool{"on": on, "off": off, "unknownFallback": unknown})
	return nil
}
`,
};

/** Writes and builds the Go probe programs for a project; returns the binary for each probe id. */
export async function buildGoProbes(project, ids, options) {
  const module = (await readFile(path.join(project, "go.mod"), "utf8")).match(/^module\s+(\S+)/m)?.[1];
  if (!module) throw new Error("go.mod has no module line");
  const wanted = ids.filter((id) => GO_PROBES[id]);
  if (!wanted.length) return {};
  for (const id of wanted) {
    const directory = path.join(project, "praxisprobe", id);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "main.go"), GO_PROBES[id](module));
  }
  const bin = path.join(project, ".runtime-bin", "probes");
  await run("go", ["build", "-o", bin + path.sep, "./praxisprobe/..."], options);
  return Object.fromEntries(wanted.map((id) => [id, path.join(bin, process.platform === "win32" ? `${id}.exe` : id)]));
}

// ---------------------------------------------------------------------------
// Django: `manage.py shell -c` scripts. Inputs arrive as PRAXIS_PROBE_* variables.

const pyReport = `
def report(value):
    import json
    print("${MARKER}" + json.dumps(value))
`;

export const DJANGO_PROBES = {
  "background-jobs": `${pyReport}
from core.tasks import example_task

result = example_task.delay("runtime-probe").get(timeout=60)
if result != {"resource_id": "runtime-probe", "status": "processed"}:
    raise SystemExit(f"example_task returned {result!r}")
report({"result": result})
`,

  // Beat persists its schedule (with every configured entry) to the --schedule store.
  "scheduled-jobs": `${pyReport}
import os
import shelve

with shelve.open(os.environ["PRAXIS_PROBE_SCHEDULE"], flag="r") as store:
    entries = store["entries"]
entry = entries.get("example-every-five-minutes")
if entry is None:
    raise SystemExit(f"celery beat registered no example entry: {sorted(entries)}")
if entry.task != "core.tasks.example_task" or entry.schedule.run_every.total_seconds() != 300:
    raise SystemExit(f"unexpected schedule entry {entry!r}")
report({"entry": entry.name, "task": entry.task, "seconds": entry.schedule.run_every.total_seconds()})
`,

  // A user to log in with; the token endpoints are then exercised over HTTP.
  "jwt-auth:user": `${pyReport}
import os

from django.contrib.auth import get_user_model

users = get_user_model()
username = os.environ["PRAXIS_PROBE_USERNAME"]
users.objects.filter(username=username).delete()
users.objects.create_user(username=username, email=username, password=os.environ["PRAXIS_PROBE_PASSWORD"])
report({"username": username})
`,

  // The generated API has no view that requires a login yet (applications add
  // their own), so the probe builds the view an application would write and runs
  // it with the project's REST_FRAMEWORK settings.
  "jwt-auth:protected": `${pyReport}
import os

from django.test import RequestFactory
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView


class Protected(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"username": request.user.get_username()})


view = Protected.as_view()
factory = RequestFactory()
statuses = {}
for name, header in {
    "access": "Bearer " + os.environ["PRAXIS_PROBE_ACCESS"],
    "refresh": "Bearer " + os.environ["PRAXIS_PROBE_REFRESH"],
    "forged": "Bearer forged.token.value",
    "none": None,
}.items():
    extra = {"HTTP_AUTHORIZATION": header} if header else {}
    response = view(factory.get("/protected", **extra))
    response.render()
    statuses[name] = response.status_code
    if name == "access" and response.data.get("username") != os.environ["PRAXIS_PROBE_USERNAME"]:
        raise SystemExit(f"the access token authenticated {response.data!r}")
if statuses != {"access": 200, "refresh": 401, "forged": 401, "none": 401}:
    raise SystemExit(f"unexpected statuses {statuses}")
report(statuses)
`,

  "kafka": `${pyReport}
import os
import signal

from core.events import consume_events, publish_event

nonce = os.environ["PRAXIS_PROBE_NONCE"]
publish_event(nonce, {"probe": nonce})
signal.alarm(90)
others = 0
for payload in consume_events():
    if payload.get("probe") == nonce:
        break
    others += 1
signal.alarm(0)
report({"key": nonce, "recordsBefore": others})
`,

  "search": `${pyReport}
import os

try:
    from elasticsearch.dsl.connections import connections
except ImportError:
    from elasticsearch_dsl.connections import connections

client = connections.get_connection()
index = "praxis-runtime-probe"
nonce = os.environ["PRAXIS_PROBE_NONCE"]
client.index(index=index, id=nonce, document={"title": nonce}, refresh=True)
hits = client.search(index=index, query={"match": {"title": nonce}})["hits"]["hits"]
if not hits or hits[0]["_id"] != nonce:
    raise SystemExit(f"search for {nonce} returned {hits!r}")
report({"index": index, "hits": len(hits)})
`,

  "email-tasks": `${pyReport}
import os

from core.email_tasks import send_email_task

sent = send_email_task.delay(
    os.environ["PRAXIS_PROBE_SUBJECT"], "Sent by Praxis runtime verification.", os.environ["PRAXIS_PROBE_RECIPIENT"]
).get(timeout=60)
if sent != 1:
    raise SystemExit(f"send_email_task returned {sent!r}")
report({"sent": sent})
`,

  "object-storage": `${pyReport}
import os
import urllib.request

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

nonce = os.environ["PRAXIS_PROBE_NONCE"]
body = f"praxis runtime probe {nonce}"
name = default_storage.save(f"runtime-probe/{nonce}.txt", ContentFile(body.encode()))
with default_storage.open(name) as stored:
    read = stored.read().decode()
if read != body:
    raise SystemExit(f"read back {read!r}, expected {body!r}")
url = default_storage.url(name)
with urllib.request.urlopen(url, timeout=10) as response:  # noqa: S310 -- presigned URL from the probe
    fetched = response.read().decode()
if fetched != body:
    raise SystemExit(f"the presigned URL returned {fetched!r}")
default_storage.delete(name)
if default_storage.exists(name):
    raise SystemExit(f"{name} still exists after delete")
report({"name": name, "bytes": len(read), "presigned": True})
`,

  "feature-flags": `${pyReport}
from django.contrib.auth.models import AnonymousUser
from django.test import RequestFactory
from waffle import get_waffle_flag_model

from core.flags import is_enabled

flags = get_waffle_flag_model()
flags.objects.update_or_create(name="runtime-probe-on", defaults={"everyone": True})
flags.objects.update_or_create(name="runtime-probe-off", defaults={"everyone": False})
request = RequestFactory().get("/")
request.user = AnonymousUser()
result = {
    "on": is_enabled(request, "runtime-probe-on"),
    "off": is_enabled(request, "runtime-probe-off"),
    "unknown": is_enabled(request, "runtime-probe-unknown"),
}
flags.objects.filter(name__startswith="runtime-probe-").delete()
if result != {"on": True, "off": False, "unknown": False}:
    raise SystemExit(f"unexpected flag values {result}")
report(result)
`,
};

// ---------------------------------------------------------------------------
// HTTP-side helpers

/** Opens a WebSocket and collects its messages. Rejects when the handshake is refused. */
export function openSocket(url, origin, { timeout = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers: { origin } });
    const messages = [];
    const waiters = new Set();
    let closed;
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`${url} did not open within ${timeout / 1000}s`));
    }, timeout);
    const flush = () => {
      for (const waiter of waiters) waiter();
    };
    socket.addEventListener("message", (event) => {
      messages.push(String(event.data));
      flush();
    });
    socket.addEventListener("close", (event) => {
      closed = event;
      flush();
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error(`${url} refused the WebSocket handshake from ${origin}`));
    });
    socket.addEventListener("open", () => {
      clearTimeout(timer);
      resolve({
        messages,
        send: (text) => socket.send(text),
        close: () => socket.close(),
        /** Resolves with the first message matching the predicate. */
        next(predicate, within = 15_000) {
          return new Promise((done, fail) => {
            const check = () => {
              const found = messages.find(predicate);
              if (found !== undefined) {
                waiters.delete(check);
                clearTimeout(limit);
                done(found);
              } else if (closed) {
                waiters.delete(check);
                clearTimeout(limit);
                fail(new Error(`${url} closed (${closed.code} ${closed.reason}) before the message arrived`));
              }
            };
            const limit = setTimeout(() => {
              waiters.delete(check);
              fail(new Error(`no matching message on ${url} within ${within / 1000}s (got ${JSON.stringify(messages)})`));
            }, within);
            waiters.add(check);
            check();
          });
        },
      });
    });
  });
}

/** Polls Mailpit's API until a message with the subject arrives. */
export async function waitForMail(api, subject, recipient, { timeout = 60_000 } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    last = await request(`${api}/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}`);
    const message = last.json?.messages?.find((candidate) => candidate.Subject === subject);
    if (message) {
      const to = (message.To ?? []).map((address) => address.Address);
      if (!to.includes(recipient)) throw new Error(`the email went to ${to.join(", ")}, expected ${recipient}`);
      return message;
    }
    await sleep(1_000);
  }
  throw new Error(`no email "${subject}" reached Mailpit within ${timeout / 1000}s (last: ${last?.status} ${last?.text?.slice(0, 300)})`);
}
