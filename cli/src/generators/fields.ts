import { snakeCase } from "./names";
import { GeneratorError } from "./types";

/**
 * `--fields "title:string,price:int,notes:text?,ownerId:ref(users)"`: the
 * columns of a resource. Each entry is `name:type`, with `?` after the type
 * for an optional (nullable) field.
 */

export const FIELD_TYPES = ["string", "text", "int", "float", "boolean", "datetime", "uuid", "ref"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_HELP: Readonly<Record<FieldType, string>> = {
  string: "short text, 1 to 255 characters (trimmed)",
  text: "long text, up to 10000 characters",
  int: "32-bit whole number",
  float: "double-precision number",
  boolean: "true or false",
  datetime: "date and time, ISO 8601 with an offset (stored as timestamptz)",
  uuid: "a UUID",
  ref: "ref(<resource>): the id of a row in another resource; the field name ends in Id (ownerId:ref(users))",
};

export interface FieldSpec {
  /** The camelCase name in the API, the zod schemas and the Prisma model. */
  name: string;
  type: FieldType;
  optional: boolean;
  /** The snake_case column. */
  column: string;
  /** For ref: the resource it points to, as typed (users). */
  target?: string;
}

const FIELD_NAME = /^[a-z][A-Za-z0-9]*$/;
/** Columns every resource has; a field may not take their names. */
export const RESERVED_FIELDS = new Set(["id", "createdAt", "updatedAt"]);

export function parseFields(input: string | undefined): FieldSpec[] {
  if (input === undefined || input.trim() === "") return [];
  const fields: FieldSpec[] = [];
  for (const raw of input.split(",")) {
    const entry = raw.trim();
    if (!entry) throw new GeneratorError("usage", `--fields has an empty entry in "${input}". Separate fields with single commas: title:string,price:int.`);
    const match = /^([^:\s]+)\s*:\s*([a-z]+)(?:\(\s*([^)\s]*)\s*\))?(\?)?$/.exec(entry);
    if (!match) {
      throw new GeneratorError("usage", `--fields entry "${entry}" is not name:type. Examples: title:string, notes:text?, ownerId:ref(users).`);
    }
    const [, name, typeName, argument, optional] = match;
    if (!FIELD_NAME.test(name)) {
      throw new GeneratorError("usage", `Field name "${name}" must be camelCase: a lowercase letter, then letters and digits (for example ownerId).`);
    }
    if (RESERVED_FIELDS.has(name)) {
      throw new GeneratorError("usage", `Field "${name}" is added to every resource already (id, createdAt, updatedAt); leave it out of --fields.`);
    }
    if (!(FIELD_TYPES as readonly string[]).includes(typeName)) {
      throw new GeneratorError(
        "usage",
        `Field "${name}" has type "${typeName}", which is not one of ${FIELD_TYPES.join(", ")}. ${typeName === "integer" || typeName === "number" ? "Use int or float." : ""}`.trim(),
      );
    }
    const type = typeName as FieldType;
    if (type === "ref") {
      if (!argument) throw new GeneratorError("usage", `Field "${name}" is a ref: name the resource it points to, as ${name}:ref(users).`);
      if (!/Id$/.test(name) || name === "Id" || name.length < 3) {
        throw new GeneratorError("usage", `Field "${name}" is a ref, so its name must end in Id (for example ${name.replace(/Id$/, "")}Id:ref(${argument})); the relation is named after the rest (${name.replace(/Id$/, "") || "owner"}).`);
      }
    } else if (argument !== undefined) {
      throw new GeneratorError("usage", `Field "${name}": only ref takes an argument (ref(users)); "${typeName}(${argument})" does not.`);
    }
    if (fields.some((field) => field.name === name)) throw new GeneratorError("usage", `Field "${name}" appears twice in --fields.`);
    fields.push({
      name,
      type,
      optional: optional === "?",
      column: snakeCase(name),
      ...(type === "ref" ? { target: argument } : {}),
    });
  }
  // A ref's relation field (owner for ownerId) must not clash with another field.
  for (const field of fields) {
    if (field.type !== "ref") continue;
    const relation = relationFieldName(field);
    if (fields.some((other) => other.name === relation) || RESERVED_FIELDS.has(relation)) {
      throw new GeneratorError("usage", `Field "${field.name}" needs a relation field named "${relation}", which another field already uses. Rename one of them.`);
    }
  }
  const columns = new Map<string, string>();
  for (const field of fields) {
    const other = columns.get(field.column);
    if (other) throw new GeneratorError("usage", `Fields "${other}" and "${field.name}" would both be stored in column ${field.column}. Rename one of them.`);
    columns.set(field.column, field.name);
  }
  return fields;
}

/** The Prisma relation field of a ref: ownerId -> owner. */
export function relationFieldName(field: FieldSpec): string {
  return field.name.replace(/Id$/, "");
}
