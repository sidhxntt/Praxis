import type { z } from "zod";
import { ValidationError, type ErrorDetails } from "./errors.js";

/**
 * Parses a request part (body, query, params) with a zod schema from the
 * module's schemas.ts. On failure it throws ValidationError, whose details map
 * each field path ("items.0.quantity"; "_" for the value itself) to its
 * messages, which the error handler returns as a 422.
 */
export function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ValidationError(toDetails(result.error));
}

export function toDetails(error: z.ZodError): ErrorDetails {
  const details: ErrorDetails = {};
  for (const issue of error.issues) {
    const field = issue.path.length > 0 ? issue.path.map(String).join(".") : "_";
    (details[field] ??= []).push(issue.message);
  }
  return details;
}
