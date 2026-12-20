import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { prisma } from "../lib/prisma.js";
import { signToken } from "./tokens.js";
import { parseCredentials } from "./validation.js";

const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown, so a miss takes as long as a wrong password.
const UNKNOWN_USER_HASH = bcrypt.hashSync("praxis-unknown-user", BCRYPT_ROUNDS);

export const authRouter = Router();

// At most 10 register or login attempts per client IP every 15 minutes.
authRouter.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many attempts; try again later" },
}));

authRouter.post("/register", async (request, response) => {
  const credentials = parseCredentials(request.body, { registering: true });
  if (!credentials.ok) {
    response.status(400).json({ error: credentials.error });
    return;
  }
  const { email, password } = credentials;

  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    response.status(409).json({ error: "Email is already registered" });
    return;
  }

  try {
    const user = await prisma.user.create({
      data: { email, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
      select: { id: true, email: true },
    });
    response.status(201).json({ user, token: signToken(user.id) });
  } catch (error) {
    // Two registrations for the same email raced past the check above.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: "Email is already registered" });
      return;
    }
    throw error;
  }
});

authRouter.post("/login", async (request, response) => {
  const credentials = parseCredentials(request.body, { registering: false });
  const user = credentials.ok
    ? await prisma.user.findUnique({ where: { email: credentials.email } })
    : null;
  const passwordMatches = await bcrypt.compare(
    credentials.ok ? credentials.password : "",
    user?.passwordHash ?? UNKNOWN_USER_HASH,
  );
  if (!user || !passwordMatches) {
    response.status(401).json({ error: "Invalid email or password" });
    return;
  }
  response.json({ user: { id: user.id, email: user.email }, token: signToken(user.id) });
});

/**
 * GET /api/me, mounted behind requireAuth: returns the signed-in user.
 * @param {import("express").Request} _request
 * @param {import("express").Response} response
 */
export async function meHandler(_request, response) {
  const user = await prisma.user.findUnique({
    where: { id: String(response.locals.userId) },
    select: { id: true, email: true },
  });
  if (!user) {
    response.status(404).json({ error: "User not found" });
    return;
  }
  response.json({ user });
}
