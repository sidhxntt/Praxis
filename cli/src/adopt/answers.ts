import http from "node:http";
import zlib from "node:zlib";
import { z } from "zod";
import type { Finding } from "../verify/types";
import { ADOPTION_FILE } from "./detect";
import { routeOf } from "./routes";
import type { SeenRequest } from "./sandbox";

/*
 * What the application answers, recorded by adopt itself: the tests an agent
 * writes check only what the agent thought of. In stage 1 the behaviour tests
 * run twice on the old code, and the shape of every answer they got is kept:
 * names and types, never a value, because the file is committed. The later
 * stages compare. What differed between the two runs is not compared.
 */

export const ANSWERS_FILE = "praxis.adoption.answers.json";

interface Shape {
  /** The media type: application/json. */
  type?: string;
  /** Headers every answer had; a cookie as "set-cookie name". */
  headers: string[];
  /** Type by path, "groups[].name": "string", "null|string". A name ending in "?" is in some answers only; the type "*" is not compared. */
  fields: Record<string, string>;
  /** Fields the items of a list were sorted by in every answer, "groups[]": ["createdAt desc"]. */
  order?: Record<string, string[]>;
}

const shapeSchema = z.strictObject({
  type: z.string().optional(),
  headers: z.array(z.string()),
  fields: z.record(z.string(), z.string()),
  order: z.record(z.string(), z.array(z.string())).optional(),
});
const recordSchema = z.strictObject({
  $comment: z.string(),
  /** By "METHOD /route status". */
  answers: z.record(z.string(), shapeSchema),
  /** For a GET without signing in: the status of the path, of the path with (or without) a trailing slash, and in capitals. */
  paths: z.record(z.string(), z.array(z.number().nullable()).length(3)),
});
export type AnswerRecord = z.infer<typeof recordSchema>;

export const serializeAnswers = (record: AnswerRecord): string => `${JSON.stringify(record, null, 1)}\n`;
export const parseAnswers = (text: string): AnswerRecord => recordSchema.parse(JSON.parse(text));

/* ------------------------------------------------------------ one run */

interface Field {
  parent: string;
  count: number;
  types: Set<string>;
}

interface Sort {
  holds: boolean;
  /** Neighbours whose values differ: how much evidence there is. */
  steps: number;
}

interface Observed {
  answers: number;
  types: Set<string>;
  headers: Map<string, number>;
  /** How often each object was seen. */
  objects: Map<string, number>;
  fields: Map<string, Field>;
  order: Map<string, Map<string, Sort>>;
}

export interface Observation {
  shapes: Map<string, Observed>;
  paths: Record<string, Array<number | null>>;
}

/** Set by the connection or for one message only, or added by a proxy: nothing a client reads. */
const NOT_KEPT = /^(date|connection|keep-alive|transfer-encoding|content-length|content-encoding|content-type|trailer|via|age|vary|server|x-powered-by|set-cookie)$/;

/** A key that is data (an ID, a date, a number, an address), not the name of a field. */
const isData = (key: string): boolean => !/^[A-Za-z_$@][\w$.:-]{0,59}$/.test(key)
  || /^[0-9a-f]{8}-?[0-9a-f]{4}-/i.test(key)
  || /@.+\./.test(key)
  || (key.match(/\d/g)?.length ?? 0) > 5
  || (/^[A-Za-z0-9_-]{16,}$/.test(key) && /\d/.test(key) && /[A-Z]/.test(key) && /[a-z]/.test(key));

const join = (path: string, key: string) => (path ? `${path}.${key}` : key);
const typeOf = (value: unknown) => (value === null ? "null" : Array.isArray(value) ? "array" : typeof value);

function look(value: unknown, path: string, seen: Observed): void {
  if (Array.isArray(value)) {
    const list = `${path}[]`;
    seen.objects.set(`${list}#`, (seen.objects.get(`${list}#`) ?? 0) + 1);
    for (const item of value) {
      note(seen, list, `${list}#`, item);
      look(item, list, seen);
    }
    sorted(value, list, seen);
  } else if (value && typeof value === "object") {
    seen.objects.set(path, (seen.objects.get(path) ?? 0) + 1);
    const counted = new Set<string>();
    for (const [key, item] of Object.entries(value)) {
      const name = join(path, isData(key) ? "*" : key);
      note(seen, name, path, item, counted.has(name));
      counted.add(name);
      look(item, name, seen);
    }
  }
}

function note(seen: Observed, name: string, parent: string, value: unknown, again = false): void {
  const field = seen.fields.get(name) ?? { parent, count: 0, types: new Set<string>() };
  if (!again) field.count += 1;
  field.types.add(typeOf(value));
  seen.fields.set(name, field);
}

/** Which fields a list is sorted by. Random strings sort by chance, so only numbers and dates count. */
function sorted(items: readonly unknown[], list: string, seen: Observed): void {
  const candidates = new Map<string, Array<number | undefined>>();
  const rank = (value: unknown) => (typeof value === "number" ? value : typeof value === "string" && /^\d{4}-\d\d-\d\d/.test(value) ? Date.parse(value) : undefined);
  items.forEach((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return;
    for (const [key, value] of Object.entries(item)) {
      if (isData(key)) continue;
      const values = candidates.get(key) ?? Array<undefined>(items.length).fill(undefined);
      values[index] = rank(value);
      candidates.set(key, values);
    }
  });
  const known = seen.order.get(list) ?? new Map<string, Sort>();
  for (const [key, values] of candidates) {
    for (const direction of ["asc", "desc"]) {
      const sort = known.get(`${key} ${direction}`) ?? { holds: true, steps: 0 };
      for (let index = 1; index < values.length; index += 1) {
        const [left, right] = direction === "asc" ? [values[index - 1], values[index]] : [values[index], values[index - 1]];
        if (left === undefined || right === undefined || Number.isNaN(left) || Number.isNaN(right) || left > right) sort.holds = false;
        else if (left < right) sort.steps += 1;
      }
      known.set(`${key} ${direction}`, sort);
    }
  }
  seen.order.set(list, known);
}

/** An answer's JSON; undefined when it is something else. */
function jsonOf({ headers, body }: SeenRequest): unknown {
  if (!body?.length || !/[/+]json\b/.test(String(headers["content-type"] ?? ""))) return undefined;
  try {
    const encoding = String(headers["content-encoding"] ?? "");
    const plain = encoding === "br" ? zlib.brotliDecompressSync(body) : encoding === "gzip" ? zlib.gunzipSync(body) : encoding === "deflate" ? zlib.inflateSync(body) : encoding ? undefined : body;
    return plain && JSON.parse(plain.toString("utf8"));
  } catch {
    return undefined;
  }
}

export function observe(routes: ReadonlyArray<{ method: string; path: string }>, seen: readonly SeenRequest[], paths: Observation["paths"]): Observation {
  const shapes = new Map<string, Observed>();
  for (const request of seen) {
    const route = routeOf(routes, request.method, request.path);
    const key = `${request.method} ${route?.path ?? "(no route)"} ${request.status}`;
    const shape = shapes.get(key) ?? { answers: 0, types: new Set(), headers: new Map(), objects: new Map(), fields: new Map(), order: new Map() };
    shapes.set(key, shape);
    shape.answers += 1;
    shape.types.add(String(request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase());
    const cookies = (request.headers["set-cookie"] ?? []).map((cookie) => cookie.split("=")[0]).filter((name) => !isData(name)).map((name) => `set-cookie ${name}`);
    for (const name of new Set([...Object.keys(request.headers).filter((header) => !NOT_KEPT.test(header)), ...cookies])) shape.headers.set(name, (shape.headers.get(name) ?? 0) + 1);
    look(jsonOf(request), "", shape);
  }
  return { shapes, paths };
}

/* ----------------------------------------------------- the paths themselves */

const PLACEHOLDER = "00000000-0000-4000-8000-000000000000";

/** Asks for every known GET route without signing in: as it is, with the trailing slash changed, and in capitals. */
export async function askPaths(port: number, routes: ReadonlyArray<{ method: string; path: string }>): Promise<Observation["paths"]> {
  const statuses: Observation["paths"] = {};
  for (const { method, path } of routes) {
    if (method !== "GET" || path === "/" || /[*()?+[\]]/.test(path)) continue;
    const parts = path.replace(/\{[^{}]*\}/g, "").split("/").map((part) => ({ part: part.startsWith(":") ? PLACEHOLDER : part, name: part.startsWith(":") }));
    const plain = parts.map(({ part }) => part).join("/");
    const capitals = parts.map(({ part, name }) => (name ? part : part.toUpperCase())).join("/");
    const answers: Array<number | null> = [];
    for (const target of [plain, plain.endsWith("/") ? plain.slice(0, -1) : `${plain}/`, capitals]) answers.push(await statusOf(port, target));
    statuses[path] = answers;
  }
  return statuses;
}

function statusOf(port: number, path: string): Promise<number | null> {
  return new Promise((resolve) => {
    const request = http.get({ host: "localhost", port, path, timeout: 5000 }, (answer) => {
      resolve(answer.statusCode ?? null);
      // An endless answer (a stream of events) is not waited for.
      answer.destroy();
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve(null));
  });
}

/** How the old application matched paths; undefined where its routes differ or nothing shows it. */
export function matchingOf(record: AnswerRecord): { trailingSlash?: "same" | "different"; letterCase?: "same" | "different" } {
  const rows = Object.values(record.paths).filter(([plain]) => plain !== null && plain !== 404 && plain !== 429);
  const agreed = (index: 1 | 2) => {
    const same = new Set(rows.filter((row) => row[index] !== null && row[index] !== 429).map((row) => row[index] === row[0]));
    return same.size === 1 ? { value: [...same][0] ? "same" as const : "different" as const } : undefined;
  };
  const [slash, letters] = [agreed(1), agreed(2)];
  return { ...(slash ? { trailingSlash: slash.value } : {}), ...(letters ? { letterCase: letters.value } : {}) };
}

/* ------------------------------------------------- what the old code does */

const compact = (types: Iterable<string>) => [...types].sort().join("|");
const always = (seen: Observed, field: Field) => field.count === (seen.objects.get(field.parent) ?? 0);
/** Everything below a path: its fields, and the items of its lists. */
const under = (path: string, parent: string) => parent !== "" && path !== parent && (path.startsWith(`${parent}.`) || path.startsWith(`${parent}[]`));

/** The two runs on the old code as one record: what they agree on. */
export function recordAnswers(first: Observation, second: Observation): AnswerRecord {
  const answers: AnswerRecord["answers"] = {};
  for (const key of [...first.shapes.keys()].sort()) {
    const [a, b] = [first.shapes.get(key)!, second.shapes.get(key)];
    if (!b) continue;
    const fields: Record<string, string> = {};
    // Keys that only one run has, on both sides: an object that maps data to values.
    const only = (left: Observed, right: Observed) => [...left.fields].filter(([name]) => !right.fields.has(name));
    const [onlyA, onlyB] = [only(a, b), only(b, a)];
    const maps = new Set(onlyA.map(([, field]) => field.parent).filter((parent) => onlyB.some(([, field]) => field.parent === parent)));
    const open = [...maps].map((parent) => join(parent, "*"));
    for (const [name, field] of [...a.fields, ...onlyB]) {
      const other = b.fields.get(name);
      const mine = a.fields.get(name);
      const types = compact(new Set([...field.types, ...(other?.types ?? [])]));
      if (!other || !mine) {
        const map = [...maps].find((parent) => name === parent || field.parent === parent || (parent === "" ? true : under(name, parent)));
        if (map === undefined) fields[name] = "*";
        continue;
      }
      // The items of a list are not "missing" from an empty one.
      const item = name.endsWith("[]");
      const steady = item || always(a, mine) === always(b, other);
      fields[!item && steady && !always(a, mine) ? `${name}?` : name] = steady && compact(mine.types) === compact(other.types) ? types : "*";
    }
    for (const name of open) fields[name] = "*";
    const order: Record<string, string[]> = {};
    for (const [list, sorts] of a.order) {
      // By chance, five neighbours are in order once in 32 runs; in two runs, once in a thousand.
      const both = [...sorts].filter(([name, sort]) => [sort, b.order.get(list)?.get(name)].every((item) => item?.holds && item.steps >= 5)).map(([name]) => name);
      if (both.length) order[list] = both.sort();
    }
    const headers = [...a.headers].filter(([name, count]) => count === a.answers && b.headers.get(name) === b.answers).map(([name]) => name).sort();
    const types = compact(new Set([...a.types, ...b.types]));
    answers[key] = {
      ...(types && a.types.size === 1 && b.types.size === 1 && !types.includes("|") ? { type: types } : {}),
      headers,
      fields: Object.fromEntries(Object.entries(fields).sort(([x], [y]) => (x < y ? -1 : 1))),
      ...(Object.keys(order).length ? { order } : {}),
    };
  }
  const paths = Object.fromEntries(Object.entries(first.paths).map(([path, statuses]) => [path, statuses.map((status, index) => (status === second.paths[path]?.[index] ? status : null))]));
  return { $comment: "Written by praxiflow adopt: names and types of what the old code answers, never values. The later stages compare with it. Do not edit; it goes when the adoption is finished.", answers, paths };
}

/* ------------------------------------------------------------ comparing */

export interface Change {
  /** "GET /v1/groups/:groupId". */
  route: string;
  status?: string;
  /** What to name to accept it: a field, "header etag", "content-type", "status 404", "order of groups", "trailing slash". */
  what: string;
  text: string;
}

/** What the application answers now that it did not, and the other way round. */
export function compareAnswers(record: AnswerRecord, now: Observation): Change[] {
  const changes: Change[] = [];
  const split = (key: string) => /^(.*) (\d+)$/.exec(key)!.slice(1) as [string, string];
  const routes = new Set(Object.keys(record.answers).map((key) => split(key)[0]));
  for (const [key, old] of Object.entries(record.answers)) {
    const [route, status] = split(key);
    const seen = now.shapes.get(key);
    if (!seen) {
      changes.push({ route, status, what: `status ${status}`, text: `was answered with ${status}, and is not any more` });
      continue;
    }
    changes.push(...compareShape(old, seen).map((change) => ({ route, status, ...change })));
  }
  for (const key of now.shapes.keys()) {
    const [route, status] = split(key);
    // A status only one of the two old runs saw is not in the record; one never seen is new.
    if (!(key in record.answers) && routes.has(route) && Number(status) >= 500) changes.push({ route, status, what: `status ${status}`, text: `is answered with ${status}, which the old code never did` });
  }
  return [...changes, ...comparePaths(record.paths, now.paths)];
}

function compareShape(old: Shape, seen: Observed): Array<Pick<Change, "what" | "text">> {
  const changes: Array<Pick<Change, "what" | "text">> = [];
  const type = compact(seen.types);
  if (old.type && type !== old.type) changes.push({ what: "content-type", text: `the content type was ${old.type} and is ${type || "missing"}` });
  for (const header of old.headers) if (seen.headers.get(header) !== seen.answers) changes.push({ what: `header ${header}`, text: `the header ${header} is ${seen.headers.has(header) ? "missing from some answers" : "gone"}` });

  const known = new Map(Object.entries(old.fields).map(([name, types]) => [name.replace(/\?$/, ""), { types, always: !name.endsWith("?") }]));
  const reported: string[] = [];
  for (const [name, { types, always: everywhere }] of known) {
    if (types === "*" || reported.some((parent) => under(name, parent))) continue;
    const parent = name.endsWith("[]") ? `${name}#` : name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : "";
    // Nothing to be missing from: its object is not there, which is a change of its own.
    if (!(seen.objects.get(parent) ?? 0)) continue;
    const field = seen.fields.get(name);
    if (!field) {
      reported.push(name);
      changes.push(name.endsWith("[]")
        ? { what: name, text: `the list ${name.slice(0, -2) || "of the answer"} is always empty now` }
        : { what: name, text: `the field ${name} (${types.replace(/\|/g, " or ")}) is gone` });
      continue;
    }
    if (everywhere && !name.endsWith("[]") && !always(seen, field)) changes.push({ what: name, text: `the field ${name} was in every answer and is missing from some` });
    const [before, after] = [types.split("|"), [...field.types]];
    const values = (list: string[]) => list.filter((item) => item !== "null");
    const fresh = values(after).filter((item) => !before.includes(item));
    const lost = !before.includes("null") && values(after).length === 0;
    if ((values(before).length > 0 && fresh.length > 0) || lost) {
      reported.push(name);
      changes.push({ what: name, text: `the field ${name} was ${before.join(" or ")} and is ${after.sort().join(" or ")}` });
    }
  }
  const added: string[] = [];
  for (const [name, field] of seen.fields) {
    if (known.has(name) || name.endsWith("[]") || added.some((parent) => under(name, parent)) || reported.some((parent) => under(name, parent))) continue;
    // Something new only where the old answers had the object it is in, and that object does not map data to values.
    const parts = name.split(".").map((_, index, all) => all.slice(0, index).join("."));
    const open = parts.some((above) => known.has(join(above, "*")) || [above, above.replace(/(\[\])+$/, "")].some((item) => known.get(item)?.types === "*"));
    const parentKnown = field.parent === "" ? known.size > 0 : known.has(field.parent) && [...known.keys()].some((other) => under(other, field.parent));
    if (open || name.endsWith("*") || !parentKnown) continue;
    added.push(name);
    changes.push({ what: name, text: `the field ${name} (${compact(field.types).replace(/\|/g, " or ")}) is new` });
  }
  for (const [list, sorts] of Object.entries(old.order ?? {})) {
    const current = seen.order.get(list);
    // Every way the list was sorted must be broken: one that holds explains the order.
    if (current && !sorts.some((sort) => current.get(sort)?.holds ?? false) && sorts.some((sort) => current.has(sort))) {
      const name = list.slice(0, -2) || "the answer";
      changes.push({ what: `order of ${name}`, text: `the list ${name} was sorted by ${sorts.join(", ")} and is not any more` });
    }
  }
  return changes;
}

function comparePaths(before: AnswerRecord["paths"], now: Observation["paths"]): Change[] {
  const changes: Change[] = [];
  const steady = (status: number | null | undefined): status is number => typeof status === "number" && status !== 429;
  for (const [path, old] of Object.entries(before)) {
    const current = now[path];
    if (!current) continue;
    const change = (index: number, what: string, shown: string) => {
      const [was, is] = [old[index], current[index]];
      if (steady(was) && steady(is) && was !== is) changes.push({ route: `GET ${path}`, what, text: `${shown} answered ${was} without signing in, and answers ${is} now` });
    };
    change(0, "status without signing in", path);
    // One that still follows the plain path has not changed in this.
    for (const [index, what, shown] of [[1, "trailing slash", path.endsWith("/") ? path.slice(0, -1) : `${path}/`], [2, "letter case", path.replace(/:?[^/]+/g, (part) => (part.startsWith(":") ? part : part.toUpperCase()))]] as const) {
      if (!(old[index] === old[0] && current[index] === current[0])) change(index, what, shown);
    }
  }
  return changes;
}

/* ------------------------------------------------- accepting and reporting */

export const acceptedSchema = z.strictObject({
  /** "GET /v1/groups/:groupId", several of them, or "*" for every route. */
  route: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  what: z.array(z.string().min(1)).min(1),
  reason: z.string().trim().min(1),
});
export type Accepted = z.infer<typeof acceptedSchema>;

const routesOf = ({ route }: Accepted) => [route].flat();
const covers = (item: Accepted, change: Change) => (item.route === "*" || routesOf(item).includes(change.route)) && item.what.includes(change.what);
const named = (item: Accepted) => (item.route === "*" ? "every route" : routesOf(item).join(", "));

/** What the decision record says about an accepted change. */
export const acceptedLine = (item: Accepted): string => `${item.route === "*" ? "Every route" : routesOf(item).map((route) => `\`${route}\``).join(", ")}: ${item.what.map((what) => `\`${what}\``).join(", ")}. ${item.reason}`;

/** One finding for each set of routes that changed alike, without the changes the person accepted. */
export function answerFindings(changes: readonly Change[], accepted: readonly Accepted[]): Finding[] {
  const rule = (change: Change) => (["trailing slash", "letter case"].includes(change.what) ? "adopt/path-matching" : "adopt/answer-changed");
  const byRoute = new Map<string, Change[]>();
  for (const change of changes) {
    if (accepted.some((item) => covers(item, change))) continue;
    const key = rule(change) === "adopt/path-matching" ? `${change.route} ${change.what}` : `${change.route} ${change.status ?? ""}`;
    byRoute.set(key, [...(byRoute.get(key) ?? []), change]);
  }
  const alike = new Map<string, Change[][]>();
  for (const list of byRoute.values()) {
    const key = rule(list[0]) === "adopt/path-matching" ? list[0].what : list.map((change) => change.text).sort().join("\n");
    alike.set(key, [...(alike.get(key) ?? []), list]);
  }
  return [...alike.values()].map((lists) => {
    const [first] = lists;
    const routes = [...new Set(lists.map(([change]) => change.route))];
    const entry = JSON.stringify({ route: routes.length === 1 ? routes[0] : rule(first[0]) === "adopt/path-matching" || routes.length > 12 ? "*" : routes, what: [...new Set(first.map((change) => change.what))], reason: "…" });
    const accept = `If the change is meant, ask the person, then add this to "accepted" in ${ADOPTION_FILE} with the reason; it becomes part of the decision record: ${entry}`;
    if (rule(first[0]) === "adopt/path-matching") {
      const shown = lists.slice(0, 6).map(([change]) => change.text);
      const slash = first[0].what === "trailing slash";
      return {
        file: null, line: null, rule: "adopt/path-matching",
        message: `${slash ? "A trailing slash" : "The letter case of a path"} is treated differently on ${lists.length} path${lists.length === 1 ? "" : "s"}:\n${shown.join("\n")}${lists.length > 6 ? `\nand ${lists.length - 6} more` : ""}`,
        fix: `Match paths as the old application did: ${slash ? "\"strict routing\" in src/app.ts, and { strict }" : "\"case sensitive routing\" in src/app.ts, and { caseSensitive }"} of every Router, must be what they were; Express's own default is off. ${accept}`,
      };
    }
    const where = [...new Set(lists.map(([change]) => `${change.route}${change.status ? ` (${change.status})` : ""}`))];
    return {
      file: null, line: null, rule: "adopt/answer-changed",
      message: `${where.slice(0, 12).join(", ")}${where.length > 12 ? ` and ${where.length - 12} more` : ""}: the answer is not what the old code gave.\n${first.map((change) => `- ${change.text}`).join("\n")}`,
      fix: `Give the answer its old shape: a client may read any part of it, whether a behaviour test does or not. ${accept}`,
    };
  });
}

/** Accepted changes that are not there: a mistyped name, or one that was undone. */
export function unusedAccepted(changes: readonly Change[], accepted: readonly Accepted[]): Finding[] {
  return accepted.flatMap((item) => {
    const idle = item.what.filter((what) => !changes.some((change) => covers({ ...item, what: [what] }, change)));
    if (idle.length === 0) return [];
    return [{ file: ADOPTION_FILE, line: null, rule: "adopt/accepted-unused", message: `"accepted" has ${idle.join(", ")} for ${named(item)}, and no such change was seen.`, fix: "Take it out, or correct the route and the name to those of the finding." }];
  });
}
