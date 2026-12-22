// Gin's side of the capability specs: the program probes and project commands
// the specs name, for a generated Go module (the server.gin layout: internal/config,
// internal/platform/<adapter>, internal/modules/<feature>, cmd/<process>).
//
// A program probe is a small Go program written to praxisprobe/<name>/main.go
// inside the generated module. It calls the project's own internal packages and
// prints one line `PRAXIS_PROBE <json>`; the spec says what that JSON must hold.
// Programs are built once per project, before the first one runs.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { capture, run } from "../../lib.mjs";
import { MARKER, probeOutput } from "../protocol.mjs";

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

// Every program loads the project's typed configuration from the API's environment
// (config.Load(os.Getenv)), as the composition root does, and calls its adapters
// and modules in internal/platform and internal/modules.
const loadConfig = `
func loadConfig() (config.Config, error) {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return config.Config{}, fmt.Errorf("load the configuration: %w", err)
	}
	return cfg, nil
}
`;

/** Program name -> Go source for a module path. */
export const GO_PROGRAMS = {
  "background-jobs": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"errors"', '"fmt"', '"os"', '"strings"', '"time"', "",
    `"${module}/internal/config"`, `"${module}/internal/modules/example"`, `"${module}/internal/platform/queue"`,
    '"github.com/hibiken/asynq"',
  ])}${goAsynqWait}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	option, err := queue.RedisOption(cfg.Redis)
	if err != nil {
		return err
	}
	jobs, err := queue.New(cfg.Redis)
	if err != nil {
		return err
	}
	defer func() { _ = jobs.Stop(context.Background()) }()
	inspector := asynq.NewInspector(option)
	defer inspector.Close()

	ctx := context.Background()
	resource := fmt.Sprintf("runtime-probe-%d", time.Now().UnixNano())
	info, err := example.EnqueueProcess(ctx, jobs, example.ProcessPayload{ResourceID: resource})
	if err != nil {
		return fmt.Errorf("enqueue the example job: %w", err)
	}
	if err := waitForSuccess(inspector, info.Queue, info.ID, 60*time.Second); err != nil {
		return err
	}

	// A payload the handler rejects must be archived without retries, proving the
	// worker ran the project's handler rather than merely draining the queue.
	invalid, err := example.NewProcessTask(example.ProcessPayload{})
	if err != nil {
		return err
	}
	rejected, err := jobs.Enqueue(ctx, invalid, asynq.MaxRetry(3))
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
    `"${module}/internal/config"`, `"${module}/internal/modules/example"`, `"${module}/internal/platform/queue"`,
    '"github.com/hibiken/asynq"',
  ])}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	option, err := queue.RedisOption(cfg.Redis)
	if err != nil {
		return err
	}
	inspector := asynq.NewInspector(option)
	defer inspector.Close()
	deadline := time.Now().Add(60 * time.Second)
	for {
		entries, err := inspector.SchedulerEntries()
		for _, entry := range entries {
			if entry.Task.Type() == example.TypeProcess && entry.Spec == "@every 5m" {
				report(map[string]string{"spec": entry.Spec, "type": entry.Task.Type(), "next": entry.Next.Format(time.RFC3339)})
				return nil
			}
		}
		if time.Now().After(deadline) {
			return fmt.Errorf("the scheduler registered no %q entry within 60s (%d entries, last error %v)", example.TypeProcess, len(entries), err)
		}
		time.Sleep(time.Second)
	}
}
`,

  "kafka": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"errors"', '"fmt"', '"os"', '"time"', "",
    `"${module}/internal/config"`, `"${module}/internal/platform/events"`,
  ])}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	bus, err := events.New(cfg.Kafka)
	if err != nil {
		return err
	}
	defer func() { _ = bus.Stop(ctx) }()
	if err := bus.Start(ctx); err != nil {
		return err
	}
	nonce := os.Getenv("PRAXIS_PROBE_NONCE")
	if err := bus.Publish(ctx, nonce, map[string]string{"probe": nonce}); err != nil {
		return fmt.Errorf("publish: %w", err)
	}
	found := errors.New("found")
	seen := 0
	err = bus.Consume(ctx, func(_ context.Context, value []byte) error {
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
    `"${module}/internal/config"`, `"${module}/internal/platform/search"`,
  ])}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	adapter, err := search.New(cfg.Search)
	if err != nil {
		return err
	}
	if err := adapter.Start(ctx); err != nil {
		return err
	}
	client := adapter.Client()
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
    '"context"', '"encoding/json"', '"errors"', '"fmt"', '"os"', '"time"', "",
    `"${module}/internal/config"`, `"${module}/internal/modules/notifications"`, `"${module}/internal/platform/queue"`,
    '"github.com/hibiken/asynq"',
  ])}${goAsynqWait}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	option, err := queue.RedisOption(cfg.Redis)
	if err != nil {
		return err
	}
	jobs, err := queue.New(cfg.Redis)
	if err != nil {
		return err
	}
	defer func() { _ = jobs.Stop(context.Background()) }()
	inspector := asynq.NewInspector(option)
	defer inspector.Close()
	info, err := notifications.EnqueueEmail(context.Background(), jobs, notifications.EmailPayload{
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
    `"${module}/internal/config"`, `"${module}/internal/platform/storage"`,
    '"github.com/aws/aws-sdk-go-v2/aws"', '"github.com/aws/aws-sdk-go-v2/service/s3"',
  ])}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	adapter, err := storage.New(ctx, cfg.Storage)
	if err != nil {
		return err
	}
	if err := adapter.Start(ctx); err != nil {
		return err
	}
	client, bucket := adapter.Client(), adapter.Bucket()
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
    `"${module}/internal/config"`, `"${module}/internal/platform/flags"`,
  ])}
func probe() error {
	if _, err := config.ParseFeatureFlags("not-a-flag"); err == nil {
		return fmt.Errorf("FEATURE_FLAGS=not-a-flag was accepted")
	}
	values, err := config.ParseFeatureFlags("runtime-probe-on=true, runtime-probe-off=false")
	if err != nil {
		return err
	}
	ctx := context.Background()
	client := flags.New(values)
	if err := client.Start(ctx); err != nil {
		return err
	}
	defer func() { _ = client.Stop(ctx) }()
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
	_ = os.Getenv
	report(map[string]bool{"on": on, "off": off, "unknownFallback": unknown})
	return nil
}
`,

  // The project's own engine (with its error-reporting middleware) serves a handler that
  // panics; the SDK is initialised by the project's errortracking adapter, with the API's
  // configuration, and the API process itself also started with SENTRY_DSN pointing at the receiver.
  "sentry-error": (module) => `${goPrelude([
    '"context"', '"encoding/json"', '"fmt"', '"io"', '"log/slog"', '"net/http"', '"net/http/httptest"', '"os"', '"time"', "",
    `"${module}/internal/config"`, `httpx "${module}/internal/http"`, `"${module}/internal/platform/errortracking"`,
    '"github.com/getsentry/sentry-go"', '"github.com/gin-gonic/gin"',
  ])}${loadConfig}
func probe() error {
	cfg, err := loadConfig()
	if err != nil {
		return err
	}
	if err := errortracking.New(cfg.Sentry).Start(context.Background()); err != nil {
		return fmt.Errorf("start Sentry: %w", err)
	}
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	engine, err := httpx.New(httpx.Options{Config: cfg, Log: log, Health: httpx.NewHealth(log, time.Second)})
	if err != nil {
		return err
	}
	message := os.Getenv("PRAXIS_PROBE_MESSAGE")
	engine.GET("/praxis-probe/panic", func(*gin.Context) { panic(message) })
	secret := os.Getenv("PRAXIS_PROBE_SECRET")
	request := httptest.NewRequest(http.MethodGet, "/praxis-probe/panic", nil)
	request.Header.Set("Authorization", "Bearer "+secret)
	request.Header.Set("Cookie", "session="+secret)
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	sentry.Flush(5 * time.Second)
	report(map[string]int{"status": recorder.Code})
	return nil
}
`,
};

/** Builds the Gin programs the specs name; returns name -> binary. */
export async function buildGoPrograms(project, names, options) {
  const module = (await readFile(path.join(project, "go.mod"), "utf8")).match(/^module\s+(\S+)/m)?.[1];
  if (!module) throw new Error("go.mod has no module line");
  const wanted = [...new Set(names)].filter((name) => GO_PROGRAMS[name]);
  if (!wanted.length) return {};
  for (const name of wanted) {
    const directory = path.join(project, "praxisprobe", name);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, "main.go"), GO_PROGRAMS[name](module));
  }
  const bin = path.join(project, ".runtime-bin", "probes");
  await run("go", ["build", "-o", bin + path.sep, "./praxisprobe/..."], options);
  return Object.fromEntries(wanted.map((name) => [name, path.join(bin, process.platform === "win32" ? `${name}.exe` : name)]));
}

/**
 * The Gin adapter for one running project: { programs, prepare(names), program(name, env), command(name, env) }.
 * `env` is the environment the API runs with.
 */
export function ginAdapter({ project, env }) {
  let binaries = {};
  return {
    stack: "gin",
    programs: Object.keys(GO_PROGRAMS),
    commands: ["seed"],
    async prepare(names) {
      binaries = await buildGoPrograms(project, names, { cwd: project, env });
    },
    async program(name, extra) {
      const binary = binaries[name];
      if (!binary) throw new Error(`no Gin program "${name}" was built`);
      const output = await run(binary, [], { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      if (name !== "seed") throw new Error(`Gin has no "${name}" command`);
      const result = await capture(path.join(project, ".runtime-bin", "seed"), [], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
