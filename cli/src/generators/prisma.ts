/**
 * Just enough of prisma/schema.prisma to place a new model next to the
 * others: model names, their tables, fields and id columns. Comments and
 * attributes the generators do not understand are kept as they are.
 */

export interface PrismaField {
  name: string;
  /** The type without ? or []. */
  type: string;
  optional: boolean;
  list: boolean;
  /** Everything after the type: @id, @default(…), @db.Uuid, @relation(…). */
  attributes: string;
  /** 0-based line in the schema. */
  line: number;
}

export interface PrismaModel {
  name: string;
  /** The table: @@map("…"), or the model name. */
  table: string;
  fields: PrismaField[];
  /** 0-based line of `model X {` and of its closing `}`. */
  start: number;
  end: number;
}

export function parsePrismaModels(schema: string): PrismaModel[] {
  const lines = schema.split("\n");
  const models: PrismaModel[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const open = /^model\s+([A-Za-z][A-Za-z0-9_]*)\s*\{\s*$/.exec(lines[index]);
    if (!open) continue;
    const model: PrismaModel = { name: open[1], table: open[1], fields: [], start: index, end: index };
    for (index += 1; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (line === "}") break;
      if (!line || line.startsWith("//")) continue;
      const map = /^@@map\(\s*"([^"]+)"\s*\)/.exec(line);
      if (map) {
        model.table = map[1];
        continue;
      }
      if (line.startsWith("@@")) continue;
      const field = /^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z][A-Za-z0-9_]*)(\[\])?(\?)?\s*(.*)$/.exec(line);
      if (field) {
        model.fields.push({
          name: field[1],
          type: field[2],
          list: field[3] === "[]",
          optional: field[4] === "?",
          attributes: field[5],
          line: index,
        });
      }
    }
    model.end = index;
    models.push(model);
  }
  return models;
}

/** The model a ref(<resource>) names: by table (users), or by model name (User, Users). */
export function findReferencedModel(models: PrismaModel[], resource: string, modelName: string): PrismaModel | undefined {
  return models.find((model) => model.table === resource)
    ?? models.find((model) => model.name === modelName)
    ?? models.find((model) => model.name.toLowerCase() === resource.toLowerCase());
}

export interface IdColumn {
  field: string;
  /** Prisma scalar type of the id: String or Int. */
  type: "String" | "Int";
  /** The native type attribute to repeat on the foreign key (@db.Uuid), or "". */
  native: string;
  /** Whether the id holds UUIDs (String @db.Uuid, or @default(uuid())). */
  uuid: boolean;
}

/** The single-column id of a model, or undefined when it has none the generators can reference. */
export function idColumn(model: PrismaModel): IdColumn | undefined {
  const id = model.fields.find((field) => /(^|\s)@id(\s|$)/.test(field.attributes));
  if (!id || id.list || id.optional) return undefined;
  if (id.type !== "String" && id.type !== "Int") return undefined;
  const native = /@db\.(Uuid|Text|VarChar\(\d+\)|Integer)\b/.exec(id.attributes);
  return {
    field: id.name,
    type: id.type,
    native: native ? `@db.${native[1]}` : "",
    uuid: /@db\.Uuid\b/.test(id.attributes) || /@default\(uuid\(/.test(id.attributes),
  };
}

const SCALARS = new Set(["String", "Int", "BigInt", "Float", "Decimal", "Boolean", "DateTime", "Json", "Bytes"]);

export function isScalarType(type: string): boolean {
  return SCALARS.has(type);
}

/** Lines of a model block, aligned the way `prisma format` aligns them. */
export function alignFields(rows: Array<[string, string, string]>): string[] {
  const nameWidth = Math.max(...rows.map(([name]) => name.length));
  const typeWidth = Math.max(...rows.map(([, type]) => type.length));
  return rows.map(([name, type, attributes]) =>
    attributes ? `  ${name.padEnd(nameWidth)} ${type.padEnd(typeWidth)} ${attributes}` : `  ${name.padEnd(nameWidth)} ${type}`);
}

/**
 * Adds a back-relation field (orders Order[] @relation("OrderOwner")) to
 * another model, as its last field, so Prisma accepts the new relation.
 */
export function addBackRelation(schema: string, model: PrismaModel, row: [string, string, string]): string {
  const lines = schema.split("\n");
  const last = model.fields.length ? model.fields[model.fields.length - 1].line : model.start;
  // Line up with the model's columns where they are wide enough, as prisma format would.
  const layout = model.fields.length ? /^(\s*)(\S+\s+)(\S+\s+)?/.exec(lines[last]) : null;
  const indent = layout ? layout[1] : "  ";
  const nameWidth = layout ? Math.max(layout[2].length - 1, row[0].length) : row[0].length;
  const typeWidth = layout?.[3] ? Math.max(layout[3].length - 1, row[1].length) : row[1].length;
  lines.splice(last + 1, 0, `${indent}${row[0].padEnd(nameWidth)} ${row[1].padEnd(typeWidth)} ${row[2]}`.trimEnd());
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------

const MIGRATION_FOLDER = /^(\d{14})_([a-z0-9_]+)$/;

/**
 * The timestamp of the next migration folder (YYYYMMDDHHMMSS). Deterministic:
 * midnight UTC of today (or of SOURCE_DATE_EPOCH), or one second after the
 * newest existing migration when that is later. Two migrations written on the
 * same day get 000000, 000001, … so the folder order is the order they were
 * generated in, whatever the clock says.
 */
export function nextMigrationTimestamp(existing: readonly string[], now: Date): string {
  const day = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}000000`;
  const latest = existing
    // Prisma accepts any name after the timestamp (20250402140210_AddOrders), so only the timestamp counts here.
    .map((folder) => /^(\d{14})_/.exec(folder)?.[1])
    .filter((value): value is string => value !== undefined)
    .sort()
    .pop();
  if (!latest || latest < day) return day;
  return addSecond(latest);
}

/** Existing migration folder names ending in _<name>, for the refusal when a name is reused. */
export function migrationsNamed(existing: readonly string[], name: string): string[] {
  return existing.filter((folder) => MIGRATION_FOLDER.exec(folder)?.[2] === name);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function addSecond(timestamp: string): string {
  const date = new Date(Date.UTC(
    Number(timestamp.slice(0, 4)),
    Number(timestamp.slice(4, 6)) - 1,
    Number(timestamp.slice(6, 8)),
    Number(timestamp.slice(8, 10)),
    Number(timestamp.slice(10, 12)),
    Number(timestamp.slice(12, 14)) + 1,
  ));
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
}

/** The generators' clock: SOURCE_DATE_EPOCH when set (reproducible builds), else now. */
export function generatorClock(env: NodeJS.ProcessEnv = process.env): Date {
  const epoch = env.SOURCE_DATE_EPOCH;
  return epoch && /^\d+$/.test(epoch) ? new Date(Number(epoch) * 1000) : new Date();
}

