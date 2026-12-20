export const MIN_PASSWORD_LENGTH = 8;
// bcrypt only reads the first 72 bytes of a password.
export const MAX_PASSWORD_BYTES = 72;
export const MIN_JWT_SECRET_LENGTH = 32;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Trims and lowercases an email so "Ada@Example.com " and "ada@example.com" are one account.
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function normalizeEmail(value) {
  if (typeof value !== "string") return undefined;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : undefined;
}

/**
 * Validates a register or login body without trusting its shape.
 * @param {unknown} body
 * @param {{ registering: boolean }} options
 * @returns {{ ok: true, email: string, password: string } | { ok: false, error: string }}
 */
export function parseCredentials(body, { registering }) {
  const input = body && typeof body === "object" ? body : {};
  const email = normalizeEmail(input.email);
  const password = typeof input.password === "string" ? input.password : undefined;
  if (!email || !password) {
    return { ok: false, error: "A valid email and a password are required" };
  }
  if (
    registering &&
    (password.length < MIN_PASSWORD_LENGTH ||
      new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES)
  ) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters and at most ${MAX_PASSWORD_BYTES} bytes`,
    };
  }
  return { ok: true, email, password };
}

/**
 * Returns the signing secret, or throws with instructions when it is missing or too short.
 * @param {string | undefined} value
 * @returns {string}
 */
export function validateJwtSecret(value) {
  const secret = value?.trim();
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be set to at least ${MIN_JWT_SECRET_LENGTH} characters. ` +
        `Generate one with: node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`,
    );
  }
  return secret;
}
