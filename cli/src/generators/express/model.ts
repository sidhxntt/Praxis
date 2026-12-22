import { FieldSpec } from "../fields";
import { IdColumn } from "../prisma";
import { ResourceNames } from "../names";

/**
 * A resource as the Express builders see it: its names, and each field with
 * what a ref points to. Built once by the resource generator from --fields
 * and prisma/schema.prisma; every file is rendered from it.
 */

export interface RefTarget {
  /** Prisma model and client delegate of the referenced resource: User, user. */
  model: string;
  delegate: string;
  /** Its table: users. */
  table: string;
  /** Its id column, which the foreign key copies. */
  id: IdColumn;
  /** The relation field on this model (owner), its name ("OrderOwner") and the back-relation field on the target (orders). */
  relationField: string;
  relationName: string;
  backField: string;
  /** The referenced resource's singular label: "user". */
  label: string;
  /** True when the resource references itself (parentId:ref(categories) inside categories). */
  self: boolean;
}

export interface ResolvedField extends FieldSpec {
  ref?: RefTarget;
}

export interface ResourceModel {
  names: ResourceNames;
  fields: ResolvedField[];
}

/** The TypeScript type of a field in the repository's row (datetime is a Date). */
export function recordType(field: ResolvedField): string {
  const base = field.type === "datetime"
    ? "Date"
    : field.type === "int" || field.type === "float" || (field.type === "ref" && field.ref?.id.type === "Int")
      ? "number"
      : field.type === "boolean"
        ? "boolean"
        : "string";
  return field.optional ? `${base} | null` : base;
}

/** The TypeScript type of a field in the API's response (datetime is an ISO string). */
export function apiType(field: ResolvedField): string {
  return recordType(field).replace("Date", "string");
}

/** The zod schema of a field's value (without optional/nullable). */
export function zodFor(field: ResolvedField): string {
  switch (field.type) {
    case "string":
      return "z.string().trim().min(1).max(255)";
    case "text":
      return "z.string().max(10_000)";
    case "int":
      return "z.int32()";
    case "float":
      return "z.number()";
    case "boolean":
      return "z.boolean()";
    case "datetime":
      return "z.iso.datetime({ offset: true }).transform((value) => new Date(value))";
    case "uuid":
      return "z.uuid()";
    case "ref":
      return field.ref?.id.uuid ? "z.uuid()" : field.ref?.id.type === "Int" ? "z.int32().positive()" : "z.string().min(1).max(255)";
  }
}

/** The OpenAPI schema lines of a field's value, unindented. */
export function openapiFor(field: ResolvedField): string[] {
  const nullable = (type: string) => (field.optional ? `type: [${type}, "null"]` : `type: ${type}`);
  switch (field.type) {
    case "string":
      return [nullable("string"), "minLength: 1", "maxLength: 255"];
    case "text":
      return [nullable("string"), "maxLength: 10000"];
    case "int":
      return [nullable("integer"), "format: int32"];
    case "float":
      return [nullable("number"), "format: double"];
    case "boolean":
      return [nullable("boolean")];
    case "datetime":
      return [nullable("string"), "format: date-time"];
    case "uuid":
      return [nullable("string"), "format: uuid"];
    case "ref":
      if (field.ref?.id.uuid) return [nullable("string"), "format: uuid", refDescription(field)];
      if (field.ref?.id.type === "Int") return [nullable("integer"), "format: int32", "minimum: 1", refDescription(field)];
      return [nullable("string"), "minLength: 1", "maxLength: 255", refDescription(field)];
  }
}

function refDescription(field: ResolvedField): string {
  return `description: Id of the ${field.ref?.label ?? "row"} it references (${field.ref?.table ?? "another table"}).`;
}

/** The Prisma column line(s) of a field: [name, type, attributes]. */
export function prismaRows(field: ResolvedField): Array<[string, string, string]> {
  const optional = field.optional ? "?" : "";
  const map = field.column !== field.name ? `@map("${field.column}")` : "";
  const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
  switch (field.type) {
    case "string":
    case "text":
      return [[field.name, `String${optional}`, map]];
    case "int":
      return [[field.name, `Int${optional}`, map]];
    case "float":
      return [[field.name, `Float${optional}`, map]];
    case "boolean":
      return [[field.name, `Boolean${optional}`, map]];
    case "datetime":
      return [[field.name, `DateTime${optional}`, join(map, "@db.Timestamptz(3)")]];
    case "uuid":
      return [[field.name, `String${optional}`, join(map, "@db.Uuid")]];
    case "ref": {
      const ref = field.ref!;
      return [
        [field.name, `${ref.id.type}${optional}`, join(map, ref.id.native)],
        [ref.relationField, `${ref.model}${optional}`, `@relation("${ref.relationName}", fields: [${field.name}], references: [${ref.id.field}], onDelete: Restrict)`],
      ];
    }
  }
}

/** A JSON-able sample value for a field, as a TypeScript expression of `variant` (1, 2, 3, …). */
export function sampleExpression(field: ResolvedField, refValue: string): string {
  const label = field.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  const capitalised = label[0].toUpperCase() + label.slice(1);
  switch (field.type) {
    case "string":
      return `\`${capitalised} \${variant}\``;
    case "text":
      return `\`${capitalised} text \${variant}\``;
    case "int":
      return "10 + variant";
    case "float":
      return "variant + 0.5";
    case "boolean":
      return "variant % 2 === 0";
    case "datetime":
      return "new Date(Date.UTC(2026, 0, variant, 10)).toISOString()";
    case "uuid":
      return "randomUUID()";
    case "ref":
      return refValue;
  }
}

/** A second valid value for the first field a PATCH can change, as [field, expression]; undefined when none fits. */
export function changedValue(fields: ResolvedField[]): [string, string] | undefined {
  for (const field of fields) {
    switch (field.type) {
      case "string":
        return [field.name, "\"Changed\""];
      case "text":
        return [field.name, "\"Changed text\""];
      case "int":
        return [field.name, "99"];
      case "float":
        return [field.name, "9.25"];
      case "boolean":
        return [field.name, "true"];
      case "datetime":
        return [field.name, "\"2027-06-15T12:00:00.000Z\""];
      default:
        break;
    }
  }
  return undefined;
}
