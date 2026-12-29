import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";

const secret = process.env.JWT_SECRET;
if (!secret) throw new Error("JWT_SECRET is not set");

export const signToken = (id: number) => jwt.sign({ id }, secret, { expiresIn: "1h" });

export const requireUser: RequestHandler = (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  try {
    res.locals.userId = (jwt.verify(token ?? "", secret) as { id: number }).id;
    next();
  } catch {
    res.status(401).json({ error: "sign in first" });
  }
};
