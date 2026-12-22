// Django's side of the capability specs: the program probes and project
// commands the specs name, for a generated Django project.
//
// A program probe is a script run through `pdm run python manage.py shell -c`,
// so it imports the project's own modules with its settings. It prints one line
// `PRAXIS_PROBE <json>`; the spec says what that JSON must hold.

import { capture, run } from "../../lib.mjs";
import { MARKER, probeOutput } from "../protocol.mjs";

const pyReport = `
def report(value):
    import json
    print("${MARKER}" + json.dumps(value))
`;

/** Program name -> script. */
export const DJANGO_PROGRAMS = {
  "background-jobs": `${pyReport}
from modules.example.tasks import example_task

result = example_task.delay("runtime-probe").get(timeout=60)
if result != {"resource_id": "runtime-probe", "status": "processed"}:
    raise SystemExit(f"example_task returned {result!r}")
report({"result": result})
`,

  // Beat persists its schedule (with every configured entry) to the --schedule store;
  // the adapter stops beat first, which closes the store.
  "scheduled-jobs": `${pyReport}
import os
import shelve

with shelve.open(os.environ["PRAXIS_PROBE_SCHEDULE"], flag="r") as store:
    entries = store["entries"]
entry = entries.get("example-every-five-minutes")
if entry is None:
    raise SystemExit(f"celery beat registered no example entry: {sorted(entries)}")
if entry.task != "example.tick" or entry.schedule.run_every.total_seconds() != 300:
    raise SystemExit(f"unexpected schedule entry {entry!r}")
report({"entry": entry.name, "task": entry.task, "seconds": entry.schedule.run_every.total_seconds()})
`,

  // A user to log in with; the token endpoints are then exercised over HTTP.
  "create-user": `${pyReport}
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
  "protected-view": `${pyReport}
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
report(statuses)
`,

  // The project's default permission class (core.http.permissions.HasScopedPermission)
  // on a view that declares the permission it needs, as an application writes one.
  "scoped-permission": `${pyReport}
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.test import RequestFactory
from rest_framework.response import Response
from rest_framework.test import force_authenticate
from rest_framework.views import APIView


class Scoped(APIView):
    required_permissions = ("auth.view_user",)

    def get(self, request):
        return Response({"status": "authorized"})


nonce = os.environ["PRAXIS_PROBE_NONCE"]
users = get_user_model()
plain = users.objects.create_user(username=f"plain-{nonce}")
allowed = users.objects.create_user(username=f"allowed-{nonce}")
allowed.user_permissions.add(Permission.objects.get(codename="view_user", content_type__app_label="auth"))
allowed = users.objects.get(pk=allowed.pk)
view = Scoped.as_view()
factory = RequestFactory()


def status(user):
    request = factory.get("/scoped")
    if user is not None:
        force_authenticate(request, user=user)
    response = view(request)
    response.render()
    return response.status_code


try:
    report({"anonymous": status(None), "without": status(plain), "with": status(allowed)})
finally:
    users.objects.filter(username__in=[plain.username, allowed.username]).delete()
`,

  // allauth starts a sign-in on POST (a GET shows a confirmation page); the test
  // client sends it through the project's URLs and middleware.
  "social-start": `${pyReport}
import os

from django.test import Client, override_settings

with override_settings(ALLOWED_HOSTS=["*"]):
    response = Client().post(os.environ["PRAXIS_PROBE_PATH"])
report({"status": response.status_code, "location": response.get("Location", "")})
`,

  // A view that raises, served through the project's middleware with the Sentry
  // SDK that config/settings initialised from SENTRY_DSN.
  "sentry-error": `${pyReport}
import os
import sys
import types

import sentry_sdk
from django.test import Client, override_settings
from django.urls import path

if not sentry_sdk.get_client().is_active():
    raise SystemExit("config/settings did not initialise Sentry from SENTRY_DSN")
message = os.environ["PRAXIS_PROBE_MESSAGE"]
secret = os.environ["PRAXIS_PROBE_SECRET"]


def boom(request):
    raise RuntimeError(message)


urls = types.ModuleType("praxis_probe_urls")
urls.urlpatterns = [path("praxis-probe/boom", boom)]
sys.modules["praxis_probe_urls"] = urls
with override_settings(ROOT_URLCONF="praxis_probe_urls", ALLOWED_HOSTS=["*"], DEBUG=False):
    response = Client(raise_request_exception=False).get(
        "/praxis-probe/boom", HTTP_AUTHORIZATION=f"Bearer {secret}", HTTP_COOKIE=f"sessionid={secret}"
    )
sentry_sdk.flush(timeout=10)
report({"status": response.status_code})
`,

  "kafka": `${pyReport}
import os
import signal

from core.platform.events import consume_events, publish_event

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

from modules.notifications.tasks import send_email_task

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

from core.platform.flags import is_enabled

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

/**
 * The Django adapter for a project's own Compose stack: each program runs in a
 * one-off container of the API image (`docker compose run --rm --no-deps api
 * python manage.py shell -c`), with the API's Compose environment, so it
 * reaches PostgreSQL, Redis, the worker's broker and the other services by
 * their in-network names. Beat's schedule store is read from a copy of the
 * stopped scheduler's /tmp. `seed` is `docker compose run --rm seed`.
 */
export function djangoComposeAdapter({ compose, workDir, env = {} }) {
  // `env`: the specs' variables the Compose file does not set (OAUTH_*, SEED_*), for every program.
  const flags = (values) => Object.entries(values).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
  const inApi = async (script, extra, volumes = []) => {
    const environment = flags({ ...env, ...extra });
    const mounts = volumes.flatMap((volume) => ["-v", volume]);
    const result = await capture("docker", [...compose, "run", "--rm", "--no-deps", "-T", ...environment, ...mounts, "api", "python", "manage.py", "shell", "-c", script], { timeout: 300_000 });
    if (result.code !== 0) throw new Error(`the program exited with ${result.code}:\n${result.output.split("\n").slice(-30).join("\n")}`);
    return result.output;
  };
  return {
    stack: "django",
    programs: Object.keys(DJANGO_PROGRAMS),
    commands: ["seed"],
    async prepare() {},
    async program(name, extra) {
      const script = DJANGO_PROGRAMS[name];
      if (!script) throw new Error(`Django has no program "${name}"`);
      if (name === "scheduled-jobs") {
        // Beat writes its schedule store on start and closes it on exit; read a copy of it.
        const copy = `${workDir}/beat-${Date.now()}`;
        await run("docker", [...compose, "stop", "scheduler"], { quiet: true, timeout: 120_000 });
        await run("docker", [...compose, "cp", "scheduler:/tmp/.", copy], { quiet: true, timeout: 120_000 });
        await run("chmod", ["-R", "a+rX", copy], { quiet: true });
        const output = await inApi(script, { ...extra, PRAXIS_PROBE_SCHEDULE: "/probe/celerybeat-schedule" }, [`${copy}:/probe:ro`]);
        return { json: probeOutput(output), text: output };
      }
      const output = await inApi(script, extra);
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      if (name !== "seed") throw new Error(`Django has no "${name}" command`);
      const result = await capture("docker", [...compose, "run", "--rm", ...flags({ ...env, ...extra }), "seed"], { timeout: 600_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}

/**
 * The Django adapter for one running project. `background` holds the worker and
 * scheduler processes; `schedule` is celery beat's --schedule store.
 */
export function djangoAdapter({ project, env, background, schedule }) {
  const manage = (args, extra, timeout = 180_000) => ({ args: ["run", "python", "manage.py", ...args], options: { cwd: project, env: { ...env, ...extra }, timeout } });
  return {
    stack: "django",
    programs: Object.keys(DJANGO_PROGRAMS),
    commands: ["seed"],
    async prepare() {},
    async program(name, extra) {
      const script = DJANGO_PROGRAMS[name];
      if (!script) throw new Error(`Django has no program "${name}"`);
      if (name === "scheduled-jobs") {
        // Beat writes its schedule store on start and closes it on exit.
        await background?.scheduler?.stop();
        extra = { ...extra, PRAXIS_PROBE_SCHEDULE: schedule };
      }
      const { args, options } = manage(["shell", "-c", script], extra);
      const output = await run("pdm", args, { ...options, quiet: true });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      if (name !== "seed") throw new Error(`Django has no "${name}" command`);
      const { args, options } = manage(["seed"], extra, 300_000);
      const result = await capture("pdm", args, options);
      return { exitCode: result.code, text: result.output };
    },
  };
}
