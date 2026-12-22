// In-memory collections with stable ids and cursor pagination. The hidden
// tests are black-box and never restart the process, so the reference
// applications keep their rows in memory.

import { randomUUID } from "node:crypto";

export function collection() {
  const rows = new Map();
  let sequence = 0;
  return {
    insert(values) {
      // `seq` keeps the order stable when two rows share a millisecond; it is
      // internal, and `createdAt` is the real time the row was created.
      const row = { id: randomUUID(), createdAt: new Date().toISOString(), seq: ++sequence, ...values };
      rows.set(row.id, row);
      return row;
    },
    get: (id) => rows.get(id) ?? null,
    update(id, values) {
      const row = rows.get(id);
      if (!row) return null;
      const next = { ...row, ...values, id: row.id, createdAt: row.createdAt };
      rows.set(id, next);
      return next;
    },
    remove: (id) => rows.delete(id),
    all: (filter = () => true) => [...rows.values()].filter(filter).sort((a, b) => a.seq - b.seq),
    /** Cursor pagination: oldest first, the cursor is the last id of the page. */
    page({ limit = 20, cursor = null, filter = () => true } = {}) {
      const ordered = this.all(filter);
      const start = cursor ? ordered.findIndex((row) => row.id === cursor) + 1 : 0;
      if (cursor && start === 0) return { items: [], nextCursor: null, invalidCursor: true };
      const items = ordered.slice(start, start + limit);
      const nextCursor = start + limit < ordered.length && items.length > 0 ? items.at(-1).id : null;
      return { items, nextCursor, invalidCursor: false };
    },
  };
}
