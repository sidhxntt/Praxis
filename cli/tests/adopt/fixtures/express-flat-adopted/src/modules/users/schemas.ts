import { InvalidEmailError } from "./errors.js";

export interface User {
  id: number;
  email: string;
  name: string | null;
}

export interface NewUser {
  email: string;
  name?: string;
}

/** The body of POST /api/users, checked as this API always has: only the email. */
export function newUser(body: unknown): NewUser {
  const { email, name } = (body ?? {}) as { email?: unknown; name?: string };
  if (typeof email !== "string" || !email.includes("@")) throw new InvalidEmailError();
  return { email, ...(name === undefined ? {} : { name }) };
}
// @praxis:schemas
