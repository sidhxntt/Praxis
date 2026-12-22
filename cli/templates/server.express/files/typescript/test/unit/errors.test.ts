import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AppError,
  ConflictError,
  INTERNAL_ERROR_MESSAGE,
  NotFoundError,
  toAppError,
  toEnvelope,
  ValidationError,
} from "../../src/http/errors.js";
import { decodeCursor, encodeCursor, parsePageRequest, toPage } from "../../src/http/pagination.js";
import { parse } from "../../src/http/validation.js";

describe("error envelope", () => {
  it("has exactly status, code, message, details (when present) and requestId", () => {
    const validation = new ValidationError({ email: ["Enter a valid email."] }, "Email is invalid.");
    expect(toEnvelope(validation, "req-1")).toEqual({
      error: {
        status: 422,
        code: "validation_failed",
        message: "Email is invalid.",
        details: { email: ["Enter a valid email."] },
        requestId: "req-1",
      },
    });
    expect(toEnvelope(new NotFoundError(), "req-2")).toEqual({
      error: { status: 404, code: "not_found", message: "The resource does not exist.", requestId: "req-2" },
    });
  });

  it("lets modules subclass AppError with their own codes", () => {
    class OrderClosedError extends ConflictError {
      constructor() {
        super("The order is closed.", "order_closed");
      }
    }
    const error = new OrderClosedError();
    expect(error).toBeInstanceOf(AppError);
    expect(error.name).toBe("OrderClosedError");
    expect(toAppError(error, { exposeInternalMessage: false })).toBe(error);
  });

  it("maps body-parser failures to their own codes", () => {
    expect(toAppError({ type: "entity.too.large", limit: 10 }, { exposeInternalMessage: false })).toMatchObject({
      status: 413,
      code: "payload_too_large",
    });
    expect(toAppError({ type: "entity.parse.failed" }, { exposeInternalMessage: false })).toMatchObject({
      status: 400,
      code: "invalid_json",
    });
    expect(toAppError({ type: "charset.unsupported" }, { exposeInternalMessage: false })).toMatchObject({ status: 415 });
  });

  it("hides an unexpected error's message in production and never includes a stack", () => {
    const failure = new Error("connection string postgresql://secret@db leaked");
    const production = toEnvelope(toAppError(failure, { exposeInternalMessage: false }), "req-3");
    expect(production.error).toEqual({ status: 500, code: "internal_error", message: INTERNAL_ERROR_MESSAGE, requestId: "req-3" });
    const development = toEnvelope(toAppError(failure, { exposeInternalMessage: true }), "req-4");
    expect(development.error.message).toBe(failure.message);
    expect(JSON.stringify(development)).not.toContain("at ");
  });
});

describe("validation", () => {
  it("throws ValidationError with details keyed by field path", () => {
    const schema = z.object({ email: z.email(), items: z.array(z.object({ quantity: z.number().int().positive() })) });
    try {
      parse(schema, { email: "nope", items: [{ quantity: 0 }] });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect(Object.keys((error as ValidationError).details ?? {}).sort()).toEqual(["email", "items.0.quantity"]);
    }
  });
});

describe("cursor pagination", () => {
  const cursorSchema = z.object({ id: z.number() });

  it("reads limit and cursor with defaults and bounds", () => {
    expect(parsePageRequest({}, cursorSchema)).toEqual({ limit: 20, cursor: undefined });
    expect(parsePageRequest({ limit: "5", cursor: encodeCursor({ id: 9 }) }, cursorSchema)).toEqual({ limit: 5, cursor: { id: 9 } });
    expect(() => parsePageRequest({ limit: "101" }, cursorSchema)).toThrow(ValidationError);
    expect(() => parsePageRequest({ limit: "0" }, cursorSchema)).toThrow(ValidationError);
  });

  it("refuses a cursor it did not issue", () => {
    expect(() => decodeCursor("not-base64-json", cursorSchema)).toThrow(ValidationError);
    expect(() => decodeCursor(encodeCursor({ other: 1 }), cursorSchema)).toThrow(ValidationError);
  });

  it("builds { items, nextCursor } from limit + 1 rows", () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const page = toPage(rows, 2, (row) => ({ id: row.id }));
    expect(page.items).toEqual([{ id: 1 }, { id: 2 }]);
    expect(decodeCursor(page.nextCursor!, cursorSchema)).toEqual({ id: 2 });
    expect(toPage(rows, 3, (row) => ({ id: row.id }))).toEqual({ items: rows, nextCursor: null });
  });
});
