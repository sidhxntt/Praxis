import { InvalidOrderError } from "./errors.js";

export interface Order {
  id: number;
  title: string;
  /** "19.99" */
  price: string;
  status: string;
}

export interface NewOrder {
  title: string;
  /** In cents. */
  price: number;
}

export function newOrder(body: unknown): NewOrder {
  const { title, price } = (body ?? {}) as { title?: unknown; price?: unknown };
  if (typeof title !== "string" || typeof price !== "number" || !Number.isInteger(price)) throw new InvalidOrderError();
  return { title, price };
}

/** An id that is not a number finds no order, so it is a 404 as it always was. */
export const orderId = (value: string): number => Number(value) || 0;
// @praxis:schemas
