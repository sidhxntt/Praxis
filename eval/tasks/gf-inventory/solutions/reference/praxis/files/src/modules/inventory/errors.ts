import { ConflictError, NotFoundError } from "../../http/errors.js";

/** No item with this id (404). */
export class ItemNotFoundError extends NotFoundError {
  constructor() {
    super("This item does not exist.", "item_not_found");
  }
}

/** The sku is already in use (409). */
export class SkuTakenError extends ConflictError {
  constructor() {
    super("An item with this sku already exists.", "sku_taken");
  }
}

/** The item has too little stock for the reservation (409). */
export class InsufficientStockError extends ConflictError {
  constructor(available: number) {
    super(`Only ${available} left in stock.`, "insufficient_stock", { details: { quantity: [`Only ${available} left in stock.`] } });
  }
}
