import { afterAll, describe, expect, it } from "vitest";
import { hostingCommands } from "../../../../src/adopt/stacks/django/detect";
import { lockedVersion, parseRequirement, requirementsOf, withPackages } from "../../../../src/adopt/stacks/django/manifest";
import { parsePython } from "../../../../src/adopt/stacks/django/python";
import { findRoutes, fromConverter, fromPattern } from "../../../../src/adopt/stacks/django/routes";
import { cleanupScratch, scratch, write } from "../../helpers";

/* What the Django stack reads without running it: Python, URLconfs, pyproject.toml and the files of a host. */

afterAll(cleanupScratch);

const routes = (files: Record<string, string>, root = "shop.urls") => {
  const found = findRoutes(new Map(Object.entries(files)), root);
  return { routes: found.routes.map(({ method, path }) => `${method} ${path}`), unread: found.unread };
};

describe("parsePython", () => {
  it("knows lines, blocks and brackets, whatever they are written with", () => {
    const [assign, definition, last] = parsePython(`x = (1 +  # one
    2) \\
    + 3
def f(a: dict[str, int] = {"k": 1}, *, b=lambda q: q):
\tif a: return """a
  # no comment"""
\twith open(rb'x\\'') as g: pass

y = 'it''s ' f"{a!r:>10} {b['c']}"; z = 1_000
`);
    expect(assign.nodes.map((node) => node.value)).toEqual(["x", "=", "", "+", "3"]);
    expect(definition.body!.map((item) => item.nodes[0].value)).toEqual(["if", "with"]);
    expect(definition.body![0].body![0].nodes[1]).toMatchObject({ kind: "text", value: "a\n  # no comment" });
    expect(last.nodes[2]).toMatchObject({ kind: "text", value: "its {…!r:>10} {…}" });
    expect(last.nodes[2].items.map((item) => item.items[0].value)).toEqual(["a", "b"]);
  });

  it.each(["", "def", "x = (", "'''open", "class A(:\n  )", "\t\n  if x\n", "f'{'", "@", "\\"])("does not fail at %j", (source) => {
    expect(() => parsePython(source)).not.toThrow();
  });
});

describe("findRoutes", () => {
  it("follows include, lists, names and packages of views", () => {
    expect(routes({
      "shop/urls.py": `
        from django.conf import settings
        from django.contrib import admin
        from django.urls import include, path, re_path
        from django.views.decorators.cache import cache_page
        from orders import urls as order_urls
        from . import pages
        from .api import v2_urls
        urlpatterns = [
            path(settings.ADMIN_URL, admin.site.urls),
            path("", pages.home),
            path("orders/", include(order_urls)),
            path("v1/", include(("orders.urls", "orders"), namespace="v1")),
            path("v2/", include(v2_urls)),
            path("cached/", cache_page(60)(pages.Board.as_view())),
            re_path(r"^files/(?P<name>[\\w.-]+)/$", pages.file),
            re_path(r"^old/(?P<rest>.*)$", pages.file),
            path("accounts/", include("allauth.urls")),
        ]
        if settings.DEBUG:
            urlpatterns += [path("debug/", pages.home)]
        urlpatterns += [path("late/", pages.save)]
      `.replace(/^ {8}/gm, ""),
      "shop/pages.py": `
from django.views.decorators.http import require_http_methods, require_POST
from django.views.generic import View, ListView
def home(request): ...
@require_POST
def save(request): ...
@require_http_methods(["GET", "PUT"])
def file(request, name): ...
class Base(View):
    def post(self, request): ...
class Board(Base):
    http_method_names = ["get", "post"]
    def get(self, request): ...
    def delete(self, request): ...
`,
      "shop/api.py": 'from django.urls import path\nfrom orders.views import OrderList\nv2_urls = [path("list/", OrderList.as_view())] + [path("again/", OrderList.as_view())]\n',
      "orders/__init__.py": "",
      "orders/urls.py": 'from django.urls import path\nfrom . import views\nurlpatterns = [path("<int:pk>/files/<path:name>", views.OrderList.as_view())]\n',
      "orders/views.py": "from rest_framework.generics import ListCreateAPIView\nclass OrderList(ListCreateAPIView):\n    pass\n",
    })).toEqual({
      routes: [
        "GET /", "GET /accounts/{*path}", "GET /admin/{*path}", "GET /cached/", "POST /cached/", "GET /files/:name/", "PUT /files/:name/", "POST /late/", "GET /old/*rest", "PUT /old/*rest",
        "GET /orders/:pk/files/*name", "POST /orders/:pk/files/*name", "GET /v1/:pk/files/*name", "POST /v1/:pk/files/*name", "GET /v2/again/", "POST /v2/again/", "GET /v2/list/", "POST /v2/list/",
      ],
      unread: [],
    });
  });

  it("knows what a router makes of a viewset", () => {
    expect(routes({
      "shop/urls.py": `
from django.urls import include, path
from rest_framework import routers
from .views import NoteViewSet, TagViewSet, LogViewSet
router = routers.SimpleRouter(trailing_slash=False)
router.register(r"notes", NoteViewSet)
plain = routers.DefaultRouter()
plain.register("tags", TagViewSet, basename="tag")
urlpatterns = [path("api/", include(router.urls)), *plain.urls, path("logs/", LogViewSet.as_view({"get": "list", "delete": "clear"}))]
`,
      "shop/views.py": `
from rest_framework import mixins, viewsets
from rest_framework.decorators import action
class NoteViewSet(viewsets.ModelViewSet):
    lookup_field = "slug"
    http_method_names = ["get", "post"]
    @action(detail=True, methods=["post", "delete"], url_path="pin-it")
    def pin(self, request, slug=None): ...
    @action(detail=False)
    def recent(self, request): ...
class TagViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    lookup_url_kwarg = "tag_id"
    def destroy(self, request, tag_id): ...
class LogViewSet(viewsets.ViewSet): ...
`,
    }).routes).toEqual(["GET /", "GET /api/notes", "POST /api/notes", "GET /api/notes/:slug", "POST /api/notes/:slug/pin-it", "GET /api/notes/recent", "DELETE /logs/", "GET /logs/", "GET /tags/", "DELETE /tags/:tag_id/"]);
  });

  it("names the entries it cannot read, and survives a circle", () => {
    expect(routes({ "shop/urls.py": 'from django.urls import include, path\nfrom x import y\nurlpatterns = [\n    path("a/", include("shop.urls")),\n    path(y.PREFIX, y.view),\n    *y.more(),\n]\n' })).toEqual({ routes: [], unread: ["shop/urls.py:5", "shop/urls.py:6"] });
    expect(routes({}, "nowhere.urls")).toEqual({ routes: [], unread: [] });
  });

  it("reads a list that is made from itself", () => {
    const start = 'from django.urls import path\nfrom rest_framework.urlpatterns import format_suffix_patterns\nfrom . import views\nurlpatterns = [path("a/", views.a)]\n';
    const views = { "shop/views.py": "def a(request): ...\n" };
    // The way Django REST framework's own tutorial writes it.
    expect(routes({ ...views, "shop/urls.py": `${start}urlpatterns = format_suffix_patterns(urlpatterns)\n` })).toEqual({ routes: ["GET /a/"], unread: [] });
    expect(routes({ ...views, "shop/urls.py": `${start}urlpatterns = urlpatterns + [path("b/", views.a)]\nurlpatterns = [*urlpatterns, path("c/", views.a)]\n` })).toEqual({ routes: ["GET /a/", "GET /b/", "GET /c/"], unread: [] });
  });

  it("survives names that lead back to themselves", () => {
    expect(routes({ "shop/urls.py": 'from django.urls import path\nfrom a import more, X\nurlpatterns = [path("x/", X.as_view())] + more\n', "a.py": "from b import again, X\nmore = again\n", "b.py": "from a import more, X\nagain = more\n" }).routes).toEqual(["GET /x/"]);
    expect(routes({ "shop/urls.py": "urlpatterns = urlpatterns\n" }).routes).toEqual([]);
  });

  it("writes addresses the way every stack does", () => {
    expect(["<pk>/", "<int:pk>/<slug:name>", "files/<path:rest>"].map(fromConverter)).toEqual([":pk/", ":pk/:name", "files/*rest"]);
    expect([String.raw`^a/(?P<pk>\d+)/$`, String.raw`^b/([^/.]+)/?$`, "^c/(?:new|old)/$", String.raw`^d\.(?P<format>[a-z0-9]+)/?$`, String.raw`^e/(?P<y>[0-9]{4})/$`].map(fromPattern)).toEqual(["a/:pk/", "b/:arg1/", "c/:arg1/", "d.:format/", "e/:y/"]);
  });
});

describe("pyproject.toml", () => {
  const toml = `[project]
name = "x"
dependencies = [
  "Django==6.0.1",  # the framework
  'psycopg[binary] >= 3.2 ; python_version > "3.10"',
  "gunicorn"   # last, without a comma
]
[project.optional-dependencies]
docs = ["mkdocs>=1"]
[dependency-groups]
dev = ["pytest==9.0.3", {include-group = "lint"}]
lint = ["ruff"]
[tool.ruff]
select = ["E"]
`;

  it("reads packages wherever they are listed", () => {
    expect(parseRequirement("Foo.Bar[a, b]>=1,<2; x")).toEqual({ name: "foo-bar", extras: ["a", "b"], range: ">=1,<2" });
    expect([...requirementsOf(new Map([["pyproject.toml", toml]])).keys()]).toEqual(["django", "psycopg", "gunicorn", "mkdocs", "pytest", "ruff"]);
    expect([...requirementsOf(new Map([["requirements.txt", "# a\n-r x.txt\ndjango==6\n"], ["pyproject.toml", '[tool.poetry.dependencies]\npython = "^3.12"\ncelery = "^5"\n']])).keys()]).toEqual(["python", "celery", "django"]);
    expect(lockedVersion('version = 1\n\n[[package]]\nname = "Django"\nversion = "6.0.9"\n', "django")).toBe("6.0.9");
  });

  it("adds a missing package and changes nothing else", async () => {
    const theirs = new Map([["pyproject.toml", { executable: false, contents: Buffer.from('[project]\ndependencies = [\n  "django==6.0.11",\n  "uvicorn==0.52.0",\n  "drf-spectacular==0.30.0",\n  "gunicorn==26.0.0",\n]\n') }]]);
    const added = async (text: string) => {
      const root = await scratch();
      await write(root, { "pyproject.toml": text });
      const { edits, ...rest } = withPackages(root, theirs, new Set(["django", "uvicorn", "drf_spectacular"]));
      return { text: edits.get("pyproject.toml")?.contents.toString("utf8"), ...rest };
    };
    expect(await added(toml)).toEqual({
      dependencies: ["drf-spectacular==0.30.0", "uvicorn==0.52.0"],
      versions: [],
      text: toml.replace('  "gunicorn"   # last, without a comma\n]', '  "gunicorn",   # last, without a comma\n  "uvicorn==0.52.0",\n  "drf-spectacular==0.30.0",\n]'),
    });
    expect((await added('[project]\ndependencies = ["django>=5"]\n'))).toMatchObject({ versions: ["django >=5 (written for 6.0.11)"], text: '[project]\ndependencies = ["django>=5", "uvicorn==0.52.0", "drf-spectacular==0.30.0"]\n' });
    expect((await added("[project]\ndependencies = []\n")).text).toBe('[project]\ndependencies = ["django==6.0.11", "uvicorn==0.52.0", "drf-spectacular==0.30.0"]\n');
  });
});

describe("hostingCommands", () => {
  it("finds what starts the application, production first", () => {
    expect(hostingCommands(new Map([
      ["compose/local/start", "#!/bin/bash\nexec python manage.py runserver 0.0.0.0:8000\n"],
      ["compose/production/start", "#!/bin/bash\npython manage.py collectstatic\nexec gunicorn shop.wsgi --bind 0.0.0.0:5000 \\\n  --workers 4\n"],
      ["Dockerfile", '# gunicorn is installed\nRUN pip install gunicorn==26\nCMD ["uvicorn", "shop.asgi:application", "--port", "80"]\n'],
      ["Procfile", "worker: celery -A shop worker\nweb: daphne shop.asgi:application\n"],
      ["docs/notes.md", "gunicorn shop.wsgi --reload"],
    ])).map(({ file, line }) => `${file}: ${line}`)).toEqual([
      "compose/production/start: gunicorn shop.wsgi --bind 0.0.0.0:5000 --workers 4",
      "Procfile: daphne shop.asgi:application",
      "Dockerfile: uvicorn shop.asgi:application --port 80",
      "Procfile: celery -A shop worker",
      "compose/local/start: python manage.py runserver 0.0.0.0:8000",
    ]);
  });
});
