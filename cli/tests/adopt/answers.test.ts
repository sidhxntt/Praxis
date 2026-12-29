import http from "node:http";
import { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { acceptedLine, answerFindings, askPaths, compareAnswers, matchingOf, observe, Observation, parseAnswers, recordAnswers, serializeAnswers, unusedAccepted } from "../../src/adopt/answers";
import type { SeenRequest } from "../../src/adopt/sandbox";

/*
 * What adopt keeps of the old code's answers, and what it says when the new
 * code answers differently (stages.test.ts runs it in a real adoption).
 */

const ROUTES = [{ method: "GET", path: "/groups" }, { method: "GET", path: "/groups/:id" }, { method: "GET", path: "/people" }];
const ID = () => crypto.randomUUID();

const answer = (path: string, body: unknown, more: Partial<SeenRequest> = {}): SeenRequest => ({
  method: "GET", path, status: 200, headers: { "content-type": "application/json; charset=utf-8", etag: 'W/"1"' }, body: Buffer.from(JSON.stringify(body)), ...more,
});
const run = (...seen: SeenRequest[]): Observation => observe(ROUTES, seen, {});
const group = (more: Record<string, unknown> = {}) => ({ id: ID(), name: "Goa", budget: null as number | null, createdAt: new Date().toISOString(), ...more });
/** What changed between two runs of the old code and one of the new. */
const changes = (first: Observation, second: Observation, now: Observation) => compareAnswers(recordAnswers(first, second), now).map(({ route, status, what, text }) => `${route} ${status ?? "-"} | ${what} | ${text}`);
const twice = (make: () => Observation, now: Observation) => changes(make(), make(), now);

describe("the record", () => {
  it("has names and types, and no value", () => {
    const seen = () => run(answer("/groups", { groups: [group({ secret: "hunter2" })], total: 1, byUser: { [ID()]: { net: 5 }, "ada@example.com": { net: 1 } } }));
    const text = serializeAnswers(recordAnswers(seen(), seen()));
    expect(parseAnswers(text).answers).toEqual({
      "GET /groups 200": {
        type: "application/json",
        headers: ["etag"],
        fields: {
          byUser: "object", "byUser.*": "object", "byUser.*.net": "number", groups: "array", "groups[]": "object", "groups[].budget": "null", "groups[].createdAt": "string",
          "groups[].id": "string", "groups[].name": "string", "groups[].secret": "string", total: "number",
        },
      },
    });
    expect(text).not.toMatch(/hunter2|Goa|ada@|\d{4}-\d\d/);
  });

  it("reads a compressed answer, and only the names of cookies", () => {
    const seen = () => run(answer("/groups", null, { headers: { "content-type": "application/json", "content-encoding": "br", "set-cookie": ["session=abc123; HttpOnly"] }, body: zlib.brotliCompressSync(JSON.stringify({ groups: [] })) }));
    expect(recordAnswers(seen(), seen()).answers["GET /groups 200"]).toMatchObject({ headers: ["set-cookie session"], fields: { groups: "array" } });
  });
});

describe("a change", () => {
  const old = () => run(answer("/groups/1", { group: group() }), answer("/groups/2", { group: group({ budget: 5, note: "x" }) }));

  it("is a field that is gone or new, or another type", () => {
    const { createdAt: _createdAt, ...rest } = group();
    expect(twice(old, run(answer("/groups/1", { group: { ...rest, id: 7, deleted: false } }), answer("/groups/2", { group: { ...rest, budget: 5, note: "x", id: 7, deleted: false } })))).toEqual([
      "GET /groups/:id 200 | group.createdAt | the field group.createdAt (string) is gone",
      "GET /groups/:id 200 | group.id | the field group.id was string and is number",
      "GET /groups/:id 200 | group.deleted | the field group.deleted (boolean) is new",
    ]);
  });

  it("is a field that was in every answer and is missing from some, or that some had and none has", () => {
    const { name: _name, ...rest } = group();
    expect(twice(old, run(answer("/groups/1", { group: group() }), answer("/groups/2", { group: rest })))).toEqual([
      "GET /groups/:id 200 | group.name | the field group.name was in every answer and is missing from some",
      "GET /groups/:id 200 | group.note | the field group.note (string) is gone",
    ]);
  });

  it("is reported once for an object, not for everything in it", () => {
    const nested = () => run(answer("/people", { page: { next: null, size: 5 }, people: [{ id: "a" }] }));
    expect(twice(nested, run(answer("/people", { people: [], extra: { a: { b: 1 } } })))).toEqual([
      "GET /people 200 | page | the field page (object) is gone",
      "GET /people 200 | people[] | the list people is always empty now",
      "GET /people 200 | extra | the field extra (object) is new",
    ]);
  });

  it("is the content type, a header, a cookie or a status", () => {
    const seen = () => run(answer("/people", { people: [] }, { headers: { "content-type": "application/json", "x-total": "3", "set-cookie": ["sid=1"] } }), answer("/groups", { error: "x" }, { status: 404 }));
    const now = run(answer("/people", {}, { headers: { "content-type": "text/html" }, body: Buffer.from("<p>") }), answer("/groups", { error: "x" }, { status: 500 }));
    expect(twice(seen, now)).toEqual([
      "GET /groups 404 | status 404 | was answered with 404, and is not any more",
      "GET /people 200 | content-type | the content type was application/json and is text/html",
      "GET /people 200 | header set-cookie sid | the header set-cookie sid is gone",
      "GET /people 200 | header x-total | the header x-total is gone",
      "GET /groups 500 | status 500 | is answered with 500, which the old code never did",
    ]);
  });

  it("is a list that is not sorted any more, when enough of it was sorted to rule out chance", () => {
    const list = (order: number[], ids = ID) => run(answer("/people", { people: order.map((rank) => ({ id: ids(), at: `2026-01-0${rank}T00:00:00Z`, rank })) }));
    const newest = () => list([7, 6, 5, 4, 3, 2, 1]);
    expect(twice(newest, list([1, 2, 3, 4, 5, 6, 7]))).toEqual(["GET /people 200 | order of people | the list people was sorted by at desc, rank desc and is not any more"]);
    expect(twice(newest, newest())).toEqual([]);
    // Too short to know, or sorted by one thing still.
    expect(twice(() => list([3, 2, 1]), list([1, 2, 3]))).toEqual([]);
    const byRank = run(answer("/people", { people: [7, 6, 5, 4, 3, 2, 1].map((rank) => ({ id: ID(), at: `2026-01-0${8 - rank}T00:00:00Z`, rank })) }));
    expect(twice(newest, byRank)).toEqual([]);
  });
});

describe("no change", () => {
  it("is null beside a value, an empty list, or a new entry of a map", () => {
    const old = () => run(answer("/groups", { groups: [group({ budget: 5 })], net: { INR: 1, [ID()]: 2 } }), answer("/groups", { groups: [group()], net: {} }));
    expect(twice(old, run(answer("/groups", { groups: [group()], net: { [ID()]: 2, [ID()]: 3, INR: 4 } })))).toEqual([]);
    expect(twice(() => run(answer("/groups", { owner: null })), run(answer("/groups", { owner: { id: "a" } })))).toEqual([]);
  });

  it("is a list that was empty in some answers", () => {
    const old = () => run(answer("/people", { people: [] }), answer("/people", { people: [{ id: 1 }] }));
    expect(recordAnswers(old(), old()).answers["GET /people 200"].fields).toEqual({ people: "array", "people[]": "object", "people[].id": "number" });
    expect(twice(old, old())).toEqual([]);
  });

  it("is what differed between the two runs of the old code", () => {
    const seen = (body: unknown) => run(answer("/groups", body));
    // By chance: a field, a type, and the names of users as keys.
    expect(changes(seen({ a: 1, sometimes: 1 }), seen({ a: "x" }), seen({ a: true }))).toEqual([]);
    expect(changes(seen({ nets: { ada: 1 } }), seen({ nets: { bob: 1 } }), seen({ nets: { eve: 1 } }))).toEqual([]);
    expect(changes(seen({ x: { a: 1 } }), seen({}), seen({ x: { b: 1 } }))).toEqual([]);
    expect(changes(run(answer("/groups", {}, { status: 429 })), run(answer("/groups", {})), run(answer("/groups", {})))).toEqual([]);
  });
});

describe("paths", () => {
  it("are asked for with a trailing slash and in capitals, and compared", async () => {
    const serve = async (matches: (path: string) => boolean) => {
      const server = http.createServer((request, response) => { response.writeHead(matches(request.url!) ? 401 : 404).end("{}"); });
      await new Promise<void>((resolve) => { server.listen(0, "localhost", resolve); });
      const statuses = await askPaths((server.address() as AddressInfo).port, [...ROUTES, { method: "POST", path: "/people" }, { method: "GET", path: "/files/*rest" }]);
      server.close();
      return statuses;
    };
    const loose = await serve((path) => /^\/(groups(\/[^/]+)?|people)\/?$/i.test(path));
    const strict = await serve((path) => /^\/(groups(\/[^/]+)?|people)$/.test(path));
    expect(loose).toEqual({ "/groups": [401, 401, 401], "/groups/:id": [401, 401, 401], "/people": [401, 401, 401] });
    const none = { shapes: new Map(), paths: loose };
    const record = recordAnswers(none, none);
    expect(matchingOf(record)).toEqual({ trailingSlash: "same", letterCase: "same" });
    expect(matchingOf(recordAnswers({ ...none, paths: strict }, { ...none, paths: strict }))).toEqual({ trailingSlash: "different", letterCase: "different" });
    expect(compareAnswers(record, none)).toEqual([]);
    const findings = answerFindings(compareAnswers(record, { ...none, paths: strict }), []);
    expect(findings.map((item) => item.rule)).toEqual(["adopt/path-matching", "adopt/path-matching"]);
    expect(findings[0].message).toBe("A trailing slash is treated differently on 3 paths:\n/groups/ answered 401 without signing in, and answers 404 now\n/groups/:id/ answered 401 without signing in, and answers 404 now\n/people/ answered 401 without signing in, and answers 404 now");
    expect(findings[1].message).toContain("/GROUPS/:id answered 401");
    // The path itself changed, and its variants with it: said once.
    const all = Object.fromEntries(Object.keys(loose).map((path) => [path, [200, 200, 200]]));
    expect(answerFindings(compareAnswers(record, { ...none, paths: all }), [])).toHaveLength(3);
  });
});

describe("a finding", () => {
  const old = () => run(answer("/groups", { a: 1, b: 1 }), answer("/people", { a: 1, b: 1 }));
  const found = compareAnswers(recordAnswers(old(), old()), run(answer("/groups", { a: 1 }), answer("/people", { a: 1 })));

  it("is one for the routes that changed alike, with what to add to accept it", () => {
    const [finding, ...rest] = answerFindings(found, []);
    expect(rest).toEqual([]);
    expect(finding).toMatchObject({ rule: "adopt/answer-changed", message: "GET /groups (200), GET /people (200): the answer is not what the old code gave.\n- the field b (number) is gone" });
    expect(finding.fix).toContain('"accepted" in praxis.adoption.json with the reason; it becomes part of the decision record: {"route":["GET /groups","GET /people"],"what":["b"],"reason":"…"}');
  });

  it("goes when the change is accepted, by route or for all, and an entry nothing needs is one itself", () => {
    const accept = (route: string, ...what: string[]) => [{ route, what, reason: "Nobody reads it." }];
    expect(answerFindings(found, accept("*", "b"))).toEqual([]);
    expect(answerFindings(found, [{ route: ["GET /groups", "GET /people"], what: ["b"], reason: "x" }])).toEqual([]);
    expect(answerFindings(found, accept("GET /groups", "b"))[0].message).toMatch(/^GET \/people \(200\): /);
    expect(unusedAccepted(found, accept("*", "b"))).toEqual([]);
    expect(unusedAccepted(found, accept("GET /groups", "b", "c"))).toMatchObject([{ rule: "adopt/accepted-unused", message: expect.stringContaining("has c for GET /groups") }]);
    expect(acceptedLine(accept("*", "b")[0])).toBe("Every route: `b`. Nobody reads it.");
  });
});
