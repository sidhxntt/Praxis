import { describe, expect, it } from "vitest";
import { compareFacts, Facts, parseAnswer, settingHash, splitFacts, steady, unlistedRoutes, withFacts } from "../../../../src/adopt/stacks/django/runtime";

/* What a running Django project says about itself, and which differences stop an adoption. */

const OLD: Facts = {
  urls: [
    { path: "/api/orders/", methods: ["GET", "POST"] }, { path: "/api/orders.:format/", methods: ["GET", "POST"] }, { path: "/api/orders/:pk/", methods: ["DELETE", "GET"], access: ["authentication_classes Token", "permission_classes IsOwner"] }, { path: "/healthz", methods: null }, { path: "/admin/*path", methods: ["GET"] },
  ],
  database: ["column shop_order.id bigint not null", "constraint shop_order_pkey on shop_order: PRIMARY KEY (id)"],
  migrations: ["auth.0001_initial", "shop.0001_initial"],
  permissions: ["shop.add_order", "shop.order"],
  settings: { "REST_FRAMEWORK.DEFAULT_PERMISSION_CLASSES": "a1", "DATABASES.default.ATOMIC_REQUESTS": "b1", "DATABASES.default.HOST": "c1", ROOT_URLCONF: "d1", DEBUG: "e1", LOGGING: "f1" },
  middleware: ["django.middleware.security.SecurityMiddleware", "django.middleware.common.CommonMiddleware"],
  apps: ["django.contrib.auth", "django.contrib.admin"],
};
const compare = (change: Partial<Facts>, more: Partial<Parameters<typeof compareFacts>[2]> = {}) => compareFacts(OLD, { ...OLD, ...change }, { moved: true, accepted: [], ...more }).map((item) => ({ rule: item.rule.replace("adopt/", ""), message: item.message }));

describe("compareFacts", () => {
  it("finds nothing after a faithful move, with Praxis's own app beside the project's", () => {
    expect(compare({
      urls: [...OLD.urls.map((item) => ({ ...item, path: item.path.replace(":pk", ":id") })), { path: "/api/health/live", methods: ["GET"] }],
      database: [...OLD.database, "column idempotency_keys.scope text not null", "index CREATE INDEX idempotency_keys_expires_at_idx ON public.idempotency_keys USING btree (expires_at)"],
      migrations: [...OLD.migrations, "core.0001_idempotency_keys"],
      settings: { ...OLD.settings, ROOT_URLCONF: "x", "DATABASES.default.HOST": "x", "REST_FRAMEWORK.EXCEPTION_HANDLER": "x", APP_CONFIG: "x" },
      middleware: [":HealthProbeMiddleware", ...OLD.middleware],
      apps: ["django.contrib.auth", "django.contrib.admin", "drf_spectacular"],
    })).toEqual([]);
  });

  it("does not take Praxis's app for granted before stage 3", () => {
    expect(compare({ migrations: [...OLD.migrations, "core.0001_idempotency_keys"], database: [...OLD.database, "column idempotency_keys.scope text"] }, { moved: false }).map((item) => item.rule)).toEqual(["schema-changed", "migration-history"]);
  });

  it.each<[string, Partial<Facts>, string, RegExp]>([
    ["a table that got another name with its app's label", { database: OLD.database.map((line) => line.replace(/shop_order/g, "orders_order")), migrations: OLD.migrations.map((name) => name.replace("shop.", "orders.")) }, "schema-changed", /Gone:\ncolumn shop_order\.id[^]*New:\ncolumn orders_order\.id/],
    ["a migration that was written for the move", { migrations: [...OLD.migrations, "shop.0002_moved"] }, "migration-history", /It would run these: shop\.0002_moved/],
    ["a permission that is gone", { permissions: ["shop.order"] }, "permissions-changed", /shop\.add_order is gone/],
    ["an address that is gone", { urls: OLD.urls.filter(({ path }) => !path.includes("format")) }, "route-gone", /\/api\/orders\.:format\//],
    ["a slash that is gone", { urls: OLD.urls.map((item) => (item.path === "/api/orders/" ? { ...item, path: "/api/orders" } : item)) }, "route-gone", /\/api\/orders\//],
    ["a method that is gone", { urls: OLD.urls.map((item) => (item.path === "/api/orders/:pk/" ? { ...item, methods: ["GET"] } : item)) }, "route-gone", /DELETE \/api\/orders\/:pk\//],
    ["who may ask for one address", { urls: OLD.urls.map((item) => (item.access ? { ...item, access: ["authentication_classes Token", "permission_classes "] } : item)) }, "access-changed", /\/api\/orders\/:pk\/: permission_classes was IsOwner and is empty/],
    ["who may ask by default", { settings: { ...OLD.settings, "REST_FRAMEWORK.DEFAULT_PERMISSION_CLASSES": "a2" } }, "setting-changed", /DEFAULT_PERMISSION_CLASSES has another value/],
    ["a transaction for every request", { settings: Object.fromEntries(Object.entries(OLD.settings).filter(([name]) => !name.includes("ATOMIC"))) }, "setting-changed", /ATOMIC_REQUESTS is gone/],
    ["a limit that was not there", { settings: { ...OLD.settings, CORS_ALLOWED_ORIGINS: "x" } }, "setting-changed", /CORS_ALLOWED_ORIGINS is new/],
    ["Praxis's rate limits", { middleware: [...OLD.middleware, ":RateLimitMiddleware"] }, "setting-changed", /:RateLimitMiddleware is new/],
    ["a middleware that is gone", { middleware: OLD.middleware.slice(1) }, "setting-changed", /SecurityMiddleware is gone/],
    ["the order of the middleware", { middleware: [...OLD.middleware].reverse() }, "setting-changed", /its order changed/],
    ["the admin", { apps: ["django.contrib.auth"] }, "setting-changed", /lost django\.contrib\.admin/],
  ])("names %s", (_name, change, rule, message) => {
    const [first] = compare(change);
    expect(first.rule).toBe(rule);
    expect(first.message).toMatch(message);
  });

  it("lets one exception handler do both error formats, as the step says, and no other handler", () => {
    const old = { ...OLD, settings: { ...OLD.settings, "REST_FRAMEWORK.EXCEPTION_HANDLER": settingHash(":shop_errors") } };
    const now = (value: string) => compareFacts(old, { ...old, settings: { ...old.settings, "REST_FRAMEWORK.EXCEPTION_HANDLER": settingHash(value) } }, { moved: true, accepted: [] });
    expect(now(":exception_handler")).toEqual([]);
    expect(now("rest_framework.views.exception_handler")).toMatchObject([{ rule: "adopt/setting-changed" }]);
  });

  it("misses an app of a package that is gone", () => {
    expect(compareFacts({ ...OLD, apps: ["django.contrib.auth", "corsheaders"] }, { ...OLD, apps: ["django.contrib.auth", "drf_spectacular"] }, { moved: true, accepted: [] })).toMatchObject([{ message: "INSTALLED_APPS lost corsheaders." }]);
  });

  it("takes a change of a setting the person wants, with its reason, and only one that is there", () => {
    const settings = { ...OLD.settings, LOGGING: "f2" };
    expect(compare({ settings }, { accepted: [{ name: "LOGGING", reason: "JSON" }] })).toEqual([]);
    expect(compare({ settings }, { accepted: [{ name: "LOGGING", reason: "JSON" }, { name: "DEBUG", reason: "x" }] })).toMatchObject([{ rule: "accepted-unused", message: expect.stringContaining("DEBUG") }]);
  });
});

describe("what the project says", () => {
  it("is read from the end of its output, with addresses as every stack writes them", () => {
    const parts = [["path", "api/"], ["pattern", String.raw`^orders/(?P<pk>[^/.]+)/$`]];
    expect(parseAnswer(`hello\npraxis-adopt-facts:${JSON.stringify({ urls: [{ parts, methods: ["GET"] }] })}\n`)).toEqual({ urls: [{ path: "/api/orders/:pk/", methods: ["GET"] }] });
    expect(parseAnswer("Traceback")).toBeUndefined();
  });

  it("keeps what two runs agree on, beside the answers", () => {
    const kept = steady(OLD, { ...OLD, settings: { ...OLD.settings, DEBUG: "other" } });
    expect(Object.keys(kept.settings)).not.toContain("DEBUG");
    const { answers, facts } = splitFacts(withFacts('{"$comment":"x","answers":{},"paths":{}}', kept));
    expect([JSON.parse(answers), facts]).toEqual([{ $comment: "x", answers: {}, paths: {} }, kept]);
  });

  it("shows which routes the list lacks", () => {
    expect(unlistedRoutes(OLD, [{ method: "GET", path: "/api/orders/" }, { method: "POST", path: "/api/orders/" }, { method: "GET", path: "/api/orders/:id/" }, { method: "POST", path: "/healthz" }, { method: "GET", path: "/admin/{*path}" }])).toMatchObject([{ rule: "adopt/route-unlisted", message: expect.stringMatching(/a route the list does not have:\nDELETE \/api\/orders\/:pk\/$/) }]);
    expect(unlistedRoutes(OLD, [{ method: "ALL", path: "/{*rest}" }])).toEqual([]);
  });
});
