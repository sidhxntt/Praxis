import { InsufficientStockError, ItemNotFoundError, SkuTakenError } from "./errors.js";
import type { InventoryRepository, ItemRecord, ReservationRecord } from "./repository.js";
import type { CreateItemInput, CreateReservationInput, PublicItem, PublicReservation } from "./schemas.js";

/**
 * Business rules of the inventory. Retried writes are handled by the project's
 * Idempotency-Key middleware (src/http/middleware/idempotency.ts), which stores
 * and replays the response, so this file only has to be correct once.
 */

export interface InventoryServiceDependencies {
  inventory: InventoryRepository;
}

export const publicItem = (item: ItemRecord): PublicItem => ({
  id: item.id,
  sku: item.sku,
  name: item.name,
  stock: item.stock,
  createdAt: item.createdAt,
});

export const publicReservation = (reservation: ReservationRecord): PublicReservation => ({
  id: reservation.id,
  itemId: reservation.itemId,
  quantity: reservation.quantity,
  status: reservation.status,
  createdAt: reservation.createdAt,
});

export function createInventoryService({ inventory }: InventoryServiceDependencies) {
  return {
    createItem(input: CreateItemInput): PublicItem {
      if (inventory.findItemBySku(input.sku)) throw new SkuTakenError();
      return publicItem(inventory.createItem({ ...input }));
    },

    listItems(): PublicItem[] {
      return inventory.listItems().map(publicItem);
    },

    getItem(id: string): PublicItem {
      const item = inventory.findItem(id);
      if (!item) throw new ItemNotFoundError();
      return publicItem(item);
    },

    /**
     * Reserves stock. Read, check and write happen without an await between
     * them, so two requests cannot both see the same stock level.
     */
    reserve(itemId: string, input: CreateReservationInput): PublicReservation {
      const item = inventory.findItem(itemId);
      if (!item) throw new ItemNotFoundError();
      if (item.stock < input.quantity) throw new InsufficientStockError(item.stock);
      inventory.setStock(item.id, item.stock - input.quantity);
      return publicReservation(inventory.createReservation({ itemId: item.id, quantity: input.quantity, status: "reserved" }));
    },
  };
}

export type InventoryService = ReturnType<typeof createInventoryService>;
