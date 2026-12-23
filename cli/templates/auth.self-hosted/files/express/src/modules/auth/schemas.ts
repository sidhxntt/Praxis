import { z } from "zod";

/**
 * Request and response shapes of the auth module (openapi/openapi.yaml has
 * the same contract as RegisterRequest, LoginRequest, RefreshRequest, User,
 * AuthSession and TokenPair).
 */

/** bcrypt reads at most 72 bytes; a longer password would be silently truncated. */
const MAX_PASSWORD_BYTES = 72;

const email = z
  .string({ error: "Enter an email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254, "Use an email address of at most 254 characters."));

export const registerSchema = z.object({
  email,
  password: z
    .string({ error: "Enter a password." })
    .min(8, "Use at least 8 characters.")
    .refine((value) => Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES, `Use at most ${MAX_PASSWORD_BYTES} bytes.`),
});

/** Login checks only that both are present; a wrong value is a 401, not a 422. */
export const loginSchema = z.object({
  email: z.string({ error: "Enter an email address." }).trim().toLowerCase().min(1, "Enter an email address."),
  password: z.string({ error: "Enter a password." }).min(1, "Enter a password."),
});

/** Refresh and revoke take the refresh token; whether it is valid is a 401, not a 422. */
export const refreshSchema = z.object({
  refresh: z.string({ error: "Send the refresh token." }).min(1, "Send the refresh token."),
});

export type RegisterInput = z.output<typeof registerSchema>;
export type LoginInput = z.output<typeof loginSchema>;
export type RefreshInput = z.output<typeof refreshSchema>;

/** A user as the API returns it: never the password hash. */
export interface PublicUser {
  id: string;
  email: string;
}

export interface AuthSession {
  user: PublicUser;
  /** The access token; send it as `Authorization: Bearer <token>`. */
  token: string;
  /** The refresh token; exchange it once at POST /api/v1/auth/token/refresh. */
  refresh: string;
}

/** What a refresh returns: the same names as on the Django and Gin stacks. */
export interface TokenPair {
  access: string;
  refresh: string;
}
