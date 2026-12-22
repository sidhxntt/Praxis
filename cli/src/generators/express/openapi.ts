import { GeneratorError } from "../types";
import { openapiFor, ResourceModel } from "./model";

/**
 * OpenAPI 3.1 text for openapi/openapi.yaml, written in the document's own
 * style (two-space YAML, shared responses and parameters by $ref) and
 * inserted at its anchors: paths at `# @praxis:openapi-paths`, schemas at
 * `# @praxis:openapi-schemas`. The document stays hand-written YAML (spec
 * 5.2): the generators edit text and never re-serialise it.
 */

const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

/** Responses and parameters the generated operations point at; server.express ships them. */
export const REQUIRED_COMPONENTS = [
  "parameters/Limit",
  "parameters/Cursor",
  "parameters/IdempotencyKey",
  "responses/BadRequest",
  "responses/NotFound",
  "responses/Conflict",
  "responses/PayloadTooLarge",
  "responses/ValidationFailed",
  "responses/RateLimited",
  "responses/InternalError",
  "schemas/ErrorEnvelope",
];

function indent(lines: string[], spaces: number): string[] {
  const pad = " ".repeat(spaces);
  return lines.map((line) => (line ? `${pad}${line}` : line));
}

const ref = (target: string) => `$ref: "#/components/${target}"`;

function response(status: string, target: string): string[] {
  return [`"${status}":`, `  ${ref(`responses/${target}`)}`];
}

function jsonResponse(status: string, description: string, schema: string): string[] {
  return [`"${status}":`, `  description: ${description}`, "  content:", "    application/json:", "      schema:", `        ${ref(`schemas/${schema}`)}`];
}

function jsonBody(schema: string): string[] {
  return ["requestBody:", "  required: true", "  content:", "    application/json:", "      schema:", `        ${ref(`schemas/${schema}`)}`];
}

/** The path items of a resource: the collection and the item. */
export function resourcePaths(model: ResourceModel): string {
  const { names } = model;
  const M = names.model;
  const tag = `tags: [${names.feature}]`;
  const collection = [
    `/api/v1/${names.segment}:`,
    "  get:",
    ...indent([
      `operationId: list${names.pluralPascal}`,
      `summary: List ${names.labelPlural}`,
      "description: Newest first, one page at a time. Pass nextCursor as ?cursor= to get the next page.",
      tag,
      "parameters:",
      `  - ${ref("parameters/Limit")}`,
      `  - ${ref("parameters/Cursor")}`,
      "responses:",
      ...indent([
        ...jsonResponse("200", `One page of ${names.labelPlural}.`, `${M}Page`),
        ...response("422", "ValidationFailed"),
        ...response("429", "RateLimited"),
        ...response("500", "InternalError"),
      ], 2),
    ], 4),
    "  post:",
    ...indent([
      `operationId: create${M}`,
      `summary: Create ${names.label}`,
      tag,
      "parameters:",
      `  - ${ref("parameters/IdempotencyKey")}`,
      ...jsonBody(`${M}Create`),
      "responses:",
      ...indent([
        ...jsonResponse("201", `The ${names.label} was created.`, M),
        ...response("400", "BadRequest"),
        ...response("409", "Conflict"),
        ...response("413", "PayloadTooLarge"),
        ...response("422", "ValidationFailed"),
        ...response("429", "RateLimited"),
        ...response("500", "InternalError"),
      ], 2),
    ], 4),
  ];
  const item = [
    `/api/v1/${names.segment}/{id}:`,
    "  parameters:",
    "    - name: id",
    "      in: path",
    "      required: true",
    `      description: The ${names.label}'s id.`,
    "      schema:",
    "        type: string",
    "        format: uuid",
    "  get:",
    ...indent([
      `operationId: get${M}`,
      `summary: Get ${names.label}`,
      tag,
      "responses:",
      ...indent([
        ...jsonResponse("200", `The ${names.label}.`, M),
        ...response("404", "NotFound"),
        ...response("422", "ValidationFailed"),
        ...response("429", "RateLimited"),
        ...response("500", "InternalError"),
      ], 2),
    ], 4),
    "  patch:",
    ...indent([
      `operationId: update${M}`,
      `summary: Update ${names.label}`,
      "description: Changes only the fields in the body; null clears an optional field.",
      tag,
      "parameters:",
      `  - ${ref("parameters/IdempotencyKey")}`,
      ...jsonBody(`${M}Update`),
      "responses:",
      ...indent([
        ...jsonResponse("200", `The ${names.label} after the change.`, M),
        ...response("400", "BadRequest"),
        ...response("404", "NotFound"),
        ...response("409", "Conflict"),
        ...response("413", "PayloadTooLarge"),
        ...response("422", "ValidationFailed"),
        ...response("429", "RateLimited"),
        ...response("500", "InternalError"),
      ], 2),
    ], 4),
    "  delete:",
    ...indent([
      `operationId: delete${M}`,
      `summary: Delete ${names.label}`,
      `description: Refused with 409 (${names.singularSnake}_in_use) while other records reference it.`,
      tag,
      "responses:",
      ...indent([
        '"204":',
        `  description: The ${names.label} was deleted.`,
        ...response("404", "NotFound"),
        ...response("409", "Conflict"),
        ...response("422", "ValidationFailed"),
        ...response("429", "RateLimited"),
        ...response("500", "InternalError"),
      ], 2),
    ], 4),
  ];
  return indent([...collection, ...item], 2).join("\n");
}

/** The component schemas of a resource: the row, its create and update bodies, and a page. */
export function resourceSchemas(model: ResourceModel): string {
  const { names, fields } = model;
  const M = names.model;
  const property = (name: string, lines: string[]) => [`${name}:`, ...indent(lines, 2)];
  const timestamps = [
    ...property("createdAt", ["type: string", "format: date-time"]),
    ...property("updatedAt", ["type: string", "format: date-time"]),
  ];
  const fieldProperties = fields.flatMap((field) => property(field.name, openapiFor(field)));
  const object = (description: string | undefined, required: string[], properties: string[]) => [
    ...(description ? [`description: ${description}`] : []),
    "type: object",
    "additionalProperties: false",
    ...(required.length ? [`required: [${required.join(", ")}]`] : []),
    ...(properties.length ? ["properties:", ...indent(properties, 2)] : ["properties: {}"]),
  ];
  const schemas = [
    `${M}:`,
    ...indent(object(`${names.label[0].toUpperCase()}${names.label.slice(1)}, as the API returns it.`, ["id", ...fields.map((field) => field.name), "createdAt", "updatedAt"], [
      ...property("id", ["type: string", "format: uuid"]),
      ...fieldProperties,
      ...timestamps,
    ]), 2),
    `${M}Create:`,
    ...indent(object(undefined, fields.filter((field) => !field.optional).map((field) => field.name), fieldProperties), 2),
    `${M}Update:`,
    ...indent(object("Any of the fields; null clears an optional one.", [], fieldProperties), 2),
    `${M}Page:`,
    ...indent([
      "description: One page of a cursor-paginated list (see PageInfo).",
      "type: object",
      "additionalProperties: false",
      "required: [items, nextCursor]",
      "properties:",
      "  items:",
      "    type: array",
      "    items:",
      `      ${ref(`schemas/${M}`)}`,
      "  nextCursor:",
      '    type: [string, "null"]',
      "    maxLength: 1024",
    ], 2),
  ];
  return indent(schemas, 4).join("\n");
}

// ---------------------------------------------------------------------------
// Reading the document
// ---------------------------------------------------------------------------

/** Component names, as "schemas/Order", "responses/NotFound", "parameters/Limit". */
export function componentNames(document: string): Set<string> {
  const names = new Set<string>();
  let inComponents = false;
  let group: string | undefined;
  for (const line of document.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      inComponents = /^components:\s*$/.test(line);
      group = undefined;
      continue;
    }
    if (!inComponents) continue;
    const groupMatch = /^ {2}([A-Za-z]+):\s*$/.exec(line);
    if (groupMatch) {
      group = groupMatch[1];
      continue;
    }
    const nameMatch = /^ {4}([A-Za-z0-9._-]+):\s*$/.exec(line);
    if (group && nameMatch) names.add(`${group}/${nameMatch[1]}`);
  }
  return names;
}

export function operationIds(document: string): Set<string> {
  const ids = new Set<string>();
  const pattern = /^\s+operationId:\s*([A-Za-z0-9_]+)\s*$/gm;
  for (let match = pattern.exec(document); match; match = pattern.exec(document)) ids.add(match[1]);
  return ids;
}

/** The path items under `paths:`, each with its methods and the line range of its block. */
export function pathItems(document: string): Array<{ path: string; methods: string[]; start: number; end: number; pathParameters: boolean }> {
  const lines = document.split(/\r?\n/);
  const items: Array<{ path: string; methods: string[]; start: number; end: number; pathParameters: boolean }> = [];
  let inPaths = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\S/.test(line)) {
      inPaths = /^paths:\s*$/.test(line);
      continue;
    }
    if (!inPaths) continue;
    const match = /^ {2}(\/[^\s:]*):\s*$/.exec(line);
    if (!match) continue;
    let end = index + 1;
    while (end < lines.length && !/^ {0,2}\S/.test(lines[end])) end += 1;
    const block = lines.slice(index + 1, end);
    items.push({
      path: match[1],
      methods: block.map((item) => /^ {4}([a-z]+):\s*$/.exec(item)?.[1]).filter((method): method is string => method !== undefined && HTTP_METHODS.includes(method)),
      start: index,
      end,
      pathParameters: block.some((item) => /^ {4}parameters:\s*$/.test(item)),
    });
  }
  return items;
}

/** The path with each {param} replaced by {}, to compare paths as the router does. */
export function pathShape(path: string): string {
  return path.replace(/\{[^}]+\}/g, "{}");
}

/** Inserts an operation into an existing path item, after its last line. */
export function insertOperation(document: string, item: { end: number }, operation: string[]): string {
  const crlf = document.includes("\r\n");
  const lines = (crlf ? document.replace(/\r\n/g, "\n") : document).split("\n");
  let at = item.end;
  while (at > 0 && lines[at - 1].trim() === "") at -= 1;
  lines.splice(at, 0, ...operation);
  const joined = lines.join("\n");
  return crlf ? joined.replace(/\n/g, "\r\n") : joined;
}

/** Refuses when the document lacks a component the generated operations reference. */
export function requireComponents(document: string, file: string, needed: string[] = REQUIRED_COMPONENTS): void {
  const present = componentNames(document);
  const missing = needed.filter((name) => !present.has(name));
  if (missing.length) {
    throw new GeneratorError(
      "missing_anchor",
      `${file} lacks ${missing.map((name) => `components/${name}`).join(", ")}, which the generated operations reference. Restore ${missing.length === 1 ? "it" : "them"} (praxiflow diff shows the foundation's version), then run the generator again. Nothing was written.`,
    );
  }
}
