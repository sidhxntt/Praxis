import { Router } from "express";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";

export const router = Router();

router.get("/", async (_req, res) => {
  res.json(await prisma.user.findMany({ orderBy: { id: "asc" }, select: { id: true, email: true, name: true } }));
});

router.post("/", async (req, res) => {
  const { email, name } = req.body ?? {};
  if (typeof email !== "string" || !email.includes("@")) throw new HttpError(400, "email is not valid");
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, "email is taken");
  const user = await prisma.user.create({ data: { email, name } });
  res.status(201).json({ id: user.id, email: user.email, name: user.name });
});
