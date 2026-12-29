import { Router } from "express";
import { requireUser } from "../auth.js";
import { prisma } from "../db.js";
import { HttpError } from "../errors.js";
import { formatPrice } from "../money.js";

const router = Router();
router.use(requireUser);

const shown = (order: { id: number; title: string; price: number; status: string }) => ({
  id: order.id,
  title: order.title,
  price: formatPrice(order.price),
  status: order.status,
});

router
  .route("/")
  .get(async (_req, res) => {
    const orders = await prisma.order.findMany({ where: { ownerId: res.locals.userId }, orderBy: { id: "asc" } });
    res.json({ orders: orders.map(shown) });
  })
  .post(async (req, res) => {
    const { title, price } = req.body ?? {};
    if (typeof title !== "string" || !Number.isInteger(price)) throw new HttpError(400, "title and price are required");
    const order = await prisma.order.create({ data: { title, price, ownerId: res.locals.userId } });
    res.status(201).set("X-Order-Id", String(order.id)).json(shown(order));
  });

// Anyone's order can be read by its id today. Adoption keeps what is there, even this.
router.get("/:id", async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: Number(req.params.id) || 0 } });
  if (!order) throw new HttpError(404, "no such order");
  res.json(shown(order));
});

router.post("/:id/close", async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: Number(req.params.id) || 0 } });
  if (!order) throw new HttpError(404, "no such order");
  res.json(shown(await prisma.order.update({ where: { id: order.id }, data: { status: "closed" } })));
});

// router.delete("/:id", ...) was removed; a route in a comment is not a route.
export default router;
