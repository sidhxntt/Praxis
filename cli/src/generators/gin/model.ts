import { FieldSpec } from "../fields";
import { pascalCase, ResourceNames } from "../names";

/**
 * A resource as the Gin builders see it: its names, its Go package, and each
 * field with its Go identifiers and types. Built once by the resource
 * generator from --fields and the migrations already in db/migrations.
 */

export interface GoField extends FieldSpec {
  /** The exported Go field name: Title, OwnerID, LaunchedAt. */
  goName: string;
  /** For ref: the referenced table, and whether it is this resource's own. */
  refTable?: string;
  self?: boolean;
}

export interface GoResource {
  names: ResourceNames;
  /** The Go package and folder: orders, order_items. */
  pkg: string;
  /** The Go module path from go.mod (example.com/shop). */
  module: string;
  fields: GoField[];
}

/** Go's initialisms in exported names: ownerId -> OwnerID, apiUrl -> APIURL. */
const INITIALISMS = new Set(["id", "url", "uri", "api", "http", "https", "json", "sql", "uuid", "ip", "html", "xml", "sku"]);

export function goName(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((word) => (INITIALISMS.has(word.toLowerCase()) ? word.toUpperCase() : pascalCase(word))).join("");
}

export function toGoFields(specs: FieldSpec[], feature: string): GoField[] {
  return specs.map((spec) => ({
    ...spec,
    goName: goName(spec.name),
    ...(spec.type === "ref" ? { refTable: spec.target, self: spec.target === feature } : {}),
  }));
}

/** The Go type of a field's value, without the pointer an optional field adds. */
export function baseType(field: GoField): string {
  switch (field.type) {
    case "int":
      return "int32";
    case "float":
      return "float64";
    case "boolean":
      return "bool";
    case "datetime":
      return "time.Time";
    default:
      return "string";
  }
}

/** The type of the field in the row and in the values the repository writes. */
export function rowType(field: GoField): string {
  return field.optional ? `*${baseType(field)}` : baseType(field);
}

/**
 * The type of the field in the create body. A required number, boolean or time
 * is a pointer, so `required` tells a missing field from a zero value.
 */
export function createType(field: GoField): string {
  if (field.optional) return `*${baseType(field)}`;
  return ["int", "float", "boolean", "datetime"].includes(field.type) ? `*${baseType(field)}` : baseType(field);
}

/** The binding (validator) tag of a create body field. */
export function createBinding(field: GoField): string {
  const rules: string[] = [field.optional ? "omitempty" : "required"];
  if (field.type === "string") rules.push("max=255");
  if (field.type === "text") rules.push("max=10000");
  if (field.type === "uuid" || field.type === "ref") rules.push("uuid");
  return rules.join(",");
}

/** The PostgreSQL column type. */
export function sqlType(field: GoField): string {
  switch (field.type) {
    case "int":
      return "integer";
    case "float":
      return "double precision";
    case "boolean":
      return "boolean";
    case "datetime":
      return "timestamptz";
    case "uuid":
    case "ref":
      return "uuid";
    default:
      return "text";
  }
}

/** The SELECT expression of a column: uuids read as text. */
export function selectExpression(field: GoField): string {
  return field.type === "uuid" || field.type === "ref" ? `${field.column}::text` : field.column;
}

/** The placeholder of a written value: uuids cast from text. */
export function placeholder(field: GoField, index: number): string {
  return field.type === "uuid" || field.type === "ref" ? `$${index}::uuid` : `$${index}`;
}

/** A Go expression for a sample value of the field (variant is an int variable in scope). */
export function goSample(field: GoField): string {
  switch (field.type) {
    case "string":
      return `fmt.Sprintf("${pascalCase(field.name)} %d", variant)`;
    case "text":
      return `fmt.Sprintf("${pascalCase(field.name)} text %d", variant)`;
    case "int":
      return "int32(10 + variant)";
    case "float":
      return "float64(variant) + 0.5";
    case "boolean":
      return "variant%2 == 0";
    case "datetime":
      return "time.Date(2026, 1, variant, 10, 0, 0, 0, time.UTC)";
    default:
      return "sampleUUID(variant)";
  }
}

/** A JSON-able sample of the field for a request body (variant in scope). */
export function jsonSample(field: GoField): string {
  return field.type === "datetime" ? `${goSample(field)}.Format(time.RFC3339)` : goSample(field);
}
