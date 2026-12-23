/**
 * Data access for links. The evaluation's reference solution keeps rows in this
 * process's memory; the layout above it is the one a Praxis module has.
 */

import { randomUUID } from "node:crypto";
import type { PublicLink } from "./schemas.js";

export interface LinkRecord extends PublicLink {
  userId: string;
  /** Keeps the order of rows stable when two share a millisecond; never returned. */
  seq: number;
}

export function createLinksRepository() {
  const rows = new Map<string, LinkRecord>();
  let sequence = 0;
  return {
    create(values: Omit<LinkRecord, "id" | "createdAt" | "seq">): LinkRecord {
      const row: LinkRecord = { ...values, id: randomUUID(), seq: ++sequence, createdAt: new Date().toISOString() };
      rows.set(row.id, row);
      return row;
    },
    findBySlug: (slug: string): LinkRecord | undefined => [...rows.values()].find((link) => link.slug === slug),
    countClick(id: string): LinkRecord | undefined {
      const link = rows.get(id);
      if (!link) return undefined;
      const next = { ...link, clicks: link.clicks + 1 };
      rows.set(id, next);
      return next;
    },
    list: (filter: (link: LinkRecord) => boolean = () => true): LinkRecord[] => [...rows.values()].sort((a, b) => a.seq - b.seq).filter(filter),
  };
}

export type LinksRepository = ReturnType<typeof createLinksRepository>;
