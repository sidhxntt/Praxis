import jwt from "jsonwebtoken";
import { validateJwtSecret } from "./validation.js";

const ALGORITHM = "HS256";

/** Called during startup so a missing secret stops the server before any user is written. */
export function assertAuthConfig() {
  validateJwtSecret(process.env.JWT_SECRET);
}

/**
 * @param {string} userId
 * @returns {string}
 */
export function signToken(userId) {
  return jwt.sign({}, validateJwtSecret(process.env.JWT_SECRET), {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: "7d",
  });
}

/**
 * Returns the user id from a valid token, or undefined for anything else.
 * @param {string} token
 * @returns {string | undefined}
 */
export function verifyToken(token) {
  try {
    const payload = jwt.verify(token, validateJwtSecret(process.env.JWT_SECRET), {
      algorithms: [ALGORITHM],
    });
    return typeof payload === "object" && typeof payload.sub === "string" ? payload.sub : undefined;
  } catch {
    return undefined;
  }
}
