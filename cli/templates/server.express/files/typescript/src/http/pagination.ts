import { z } from "zod";
import { ValidationError } from "./errors.js";
import { parse } from "./validation.js";

/**
 * Cursor pagination, the same on every Praxis stack: `?limit=&cursor=` in,
 * `{ "items": [...], "nextCursor": "…" | null }` out. A cursor is opaque to
 * clients: base64url JSON of whatever the repository needs to continue (for
 * example the last row's createdAt and id).
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface PageRequest<C> {
  limit: number;
  /** The decoded cursor, or undefined for the first page. */
  cursor: C | undefined;
}

const queryShape = z.object({
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
  cursor: z.string().min(1).max(1024).optional(),
});

/** Reads `limit` and `cursor` from a request's query; the cursor is checked against `cursorSchema`. */
export function parsePageRequest<C>(query: unknown, cursorSchema: z.ZodType<C>): PageRequest<C> {
  const { limit, cursor } = parse(queryShape, pick(query));
  return { limit, cursor: cursor === undefined ? undefined : decodeCursor(cursor, cursorSchema) };
}

export function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodeCursor<C>(cursor: string, schema: z.ZodType<C>): C {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new ValidationError({ cursor: ["The cursor is not valid. Use the nextCursor of the previous page."] });
  }
  const result = schema.safeParse(decoded);
  if (!result.success) {
    throw new ValidationError({ cursor: ["The cursor is not valid. Use the nextCursor of the previous page."] });
  }
  return result.data;
}

/**
 * Builds a page from rows fetched with `take: limit + 1`: the extra row only
 * says whether another page exists, and the last returned row becomes the
 * cursor.
 */
export function toPage<T, C>(rows: T[], limit: number, cursorOf: (item: T) => C): Page<T> {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last !== undefined ? encodeCursor(cursorOf(last)) : null,
  };
}

function pick(query: unknown): { limit?: unknown; cursor?: unknown } {
  if (typeof query !== "object" || query === null) return {};
  const { limit, cursor } = query as Record<string, unknown>;
  return { limit, cursor };
}
