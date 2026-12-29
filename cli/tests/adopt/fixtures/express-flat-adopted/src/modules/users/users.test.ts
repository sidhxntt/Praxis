import { describe, expect, it } from "vitest";
import type { User } from "./schemas.js";
import { newUser } from "./schemas.js";
import { createUsersService } from "./service.js";

describe("users module", () => {
  it("creates a user once per email", async () => {
    const rows: User[] = [];
    const service = createUsersService({
      users: {
        list: async () => rows,
        emailExists: async (email) => rows.some((row) => row.email === email),
        create: async ({ email, name }) => {
          const row = { id: rows.length + 1, email, name: name ?? null };
          rows.push(row);
          return row;
        },
      },
    });
    expect(await service.create({ email: "ada@example.com" })).toEqual({ id: 1, email: "ada@example.com", name: null });
    await expect(service.create({ email: "ada@example.com" })).rejects.toMatchObject({ status: 409 });
    expect(await service.list()).toHaveLength(1);
  });

  it("refuses a body without an email", () => {
    for (const body of [undefined, {}, { email: 1 }, { email: "nope" }]) expect(() => newUser(body)).toThrow("email is not valid");
  });
});
