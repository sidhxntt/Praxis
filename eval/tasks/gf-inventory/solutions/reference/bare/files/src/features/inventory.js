// Items and reservations, with an idempotency store for retried writes.

import { createHash } from "node:crypto";
import { collection } from "../store.js";
import { HttpError, conflict, notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const items = collection();
export const reservations = collection();

/** Idempotency-Key -> { fingerprint, response }. */
const idempotent = new Map();

export const publicItem = (item) => ({
  id: item.id,
  sku: item.sku,
  name: item.name,
  stock: item.stock,
  createdAt: item.createdAt,
});

export const publicReservation = (reservation) => ({
  id: reservation.id,
  itemId: reservation.itemId,
  quantity: reservation.quantity,
  status: reservation.status,
  createdAt: reservation.createdAt,
});

const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validateItem(body) {
  const sku = body?.sku;
  if (typeof sku !== "string" || sku.trim() === "" || sku.trim().length > 40) throw unprocessable("validation failed", { sku: ["Use 1 to 40 characters."] });
  const name = body?.name;
  if (typeof name !== "string" || name.trim() === "" || name.trim().length > 120) throw unprocessable("validation failed", { name: ["Use 1 to 120 characters."] });
  if (!whole(body?.stock, 0, 1_000_000)) throw unprocessable("validation failed", { stock: ["Use a whole number between 0 and 1000000."] });
  return { sku: sku.trim(), name: name.trim(), stock: body.stock };
}

const fingerprint = (path, body) => createHash("sha256").update(`${path}\n${JSON.stringify(body ?? null)}`).digest("hex");

export const inventoryRoutes = [
  {
    method: "POST",
    path: "/api/v1/items",
    handler: (ctx) => {
      requireUser(ctx);
      const values = validateItem(ctx.body);
      if (items.all((item) => item.sku === values.sku).length > 0) throw conflict("an item with this sku already exists");
      return { status: 201, body: publicItem(items.insert(values)) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/items",
    handler: () => ({ status: 200, body: { items: items.all().map(publicItem) } }),
  },
  {
    method: "GET",
    path: "/api/v1/items/:id",
    handler: (ctx) => {
      const item = items.get(ctx.params.id);
      if (!item) throw notFound("item not found");
      return { status: 200, body: publicItem(item) };
    },
  },
  {
    method: "POST",
    path: "/api/v1/items/:id/reservations",
    handler: (ctx) => {
      requireUser(ctx);
      const key = ctx.headers["idempotency-key"];
      const print = fingerprint(`/api/v1/items/${ctx.params.id}/reservations`, ctx.body);
      if (typeof key === "string" && key !== "") {
        const stored = idempotent.get(key);
        if (stored && stored.fingerprint !== print) throw new HttpError(409, "idempotency_key_reused", "this Idempotency-Key was already used for a different request");
        if (stored) return stored.response;
      }
      const item = items.get(ctx.params.id);
      if (!item) throw notFound("item not found");
      if (!whole(ctx.body?.quantity, 1, 1000)) throw unprocessable("validation failed", { quantity: ["Use a whole number between 1 and 1000."] });
      if (item.stock < ctx.body.quantity) throw conflict("the item has too little stock", { stock: [`Only ${item.stock} left.`] });

      items.update(item.id, { stock: item.stock - ctx.body.quantity });
      const reservation = reservations.insert({ itemId: item.id, quantity: ctx.body.quantity, status: "reserved" });
      const response = { status: 201, body: publicReservation(reservation) };
      if (typeof key === "string" && key !== "") idempotent.set(key, { fingerprint: print, response });
      return response;
    },
  },
];
