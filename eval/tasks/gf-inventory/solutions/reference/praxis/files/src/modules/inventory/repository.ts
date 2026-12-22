/**
 * Data access for items and reservations. The evaluation's reference solution
 * keeps rows in this process's memory; the layout above it is the one a Praxis
 * module has.
 */

import { randomUUID } from "node:crypto";
import type { PublicItem, PublicReservation } from "./schemas.js";

export interface ItemRecord extends PublicItem {
  seq: number;
}

export interface ReservationRecord extends PublicReservation {
  seq: number;
}

export function createInventoryRepository() {
  const items = new Map<string, ItemRecord>();
  const reservations = new Map<string, ReservationRecord>();
  let sequence = 0;
  return {
    createItem(values: Omit<ItemRecord, "id" | "createdAt" | "seq">): ItemRecord {
      const row: ItemRecord = { ...values, id: randomUUID(), seq: ++sequence, createdAt: new Date().toISOString() };
      items.set(row.id, row);
      return row;
    },
    findItem: (id: string): ItemRecord | undefined => items.get(id),
    findItemBySku: (sku: string): ItemRecord | undefined => [...items.values()].find((item) => item.sku === sku),
    listItems: (): ItemRecord[] => [...items.values()].sort((a, b) => a.seq - b.seq),
    setStock(id: string, stock: number): ItemRecord | undefined {
      const item = items.get(id);
      if (!item) return undefined;
      const next = { ...item, stock };
      items.set(id, next);
      return next;
    },
    createReservation(values: Omit<ReservationRecord, "id" | "createdAt" | "seq">): ReservationRecord {
      const row: ReservationRecord = { ...values, id: randomUUID(), seq: ++sequence, createdAt: new Date().toISOString() };
      reservations.set(row.id, row);
      return row;
    },
  };
}

export type InventoryRepository = ReturnType<typeof createInventoryRepository>;
