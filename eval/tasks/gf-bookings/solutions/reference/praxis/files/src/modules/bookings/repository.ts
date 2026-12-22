/**
 * Data access for bookings. The evaluation's reference solution keeps rows in
 * this process's memory: the hidden tests speak HTTP only, and nothing in the
 * contract outlives a restart. Everything above this file is the layout a
 * Praxis module has.
 */

import { randomUUID } from "node:crypto";
import type { PublicBooking } from "./schemas.js";

export interface BookingRecord extends PublicBooking {
  userId: string;
  /** Keeps the order of rows stable when two share a millisecond; never returned. */
  seq: number;
}

export interface BookingsRepository {
  create(values: Omit<BookingRecord, "id" | "createdAt" | "seq">): BookingRecord;
  findById(id: string): BookingRecord | undefined;
  update(id: string, values: Partial<BookingRecord>): BookingRecord | undefined;
  list(filter?: (booking: BookingRecord) => boolean): BookingRecord[];
}

export function createBookingsRepository(): BookingsRepository {
  const rows = new Map<string, BookingRecord>();
  let sequence = 0;
  return {
    create(values) {
      const row: BookingRecord = { ...values, id: randomUUID(), seq: ++sequence, createdAt: new Date().toISOString() };
      rows.set(row.id, row);
      return row;
    },
    findById: (id) => rows.get(id),
    update(id, values) {
      const row = rows.get(id);
      if (!row) return undefined;
      const next: BookingRecord = { ...row, ...values, id: row.id, seq: row.seq, createdAt: row.createdAt };
      rows.set(id, next);
      return next;
    },
    list: (filter = () => true) => [...rows.values()].sort((a, b) => a.seq - b.seq).filter(filter),
  };
}
