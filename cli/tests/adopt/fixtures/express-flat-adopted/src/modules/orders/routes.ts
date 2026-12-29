import { Router, type RequestHandler } from "express";
import { newOrder, orderId } from "./schemas.js";
import type { OrdersService } from "./service.js";
// @praxis:imports

/** The signed-in user's orders. Any signed-in user can read and close an order by its id, as before adoption. */
export function createOrdersRoutes(service: OrdersService, requireUser: RequestHandler): Router {
  const router = Router();

  // @praxis:endpoints

  router.use("/orders", requireUser);

  router.get("/orders", async (_request, response) => {
    response.json({ orders: await service.list(response.locals.userId) });
  });

  router.post("/orders", async (request, response) => {
    const order = await service.create(response.locals.userId, newOrder(request.body));
    response.status(201).set("X-Order-Id", String(order.id)).json(order);
  });

  router.get("/orders/:id", async (request, response) => {
    response.json(await service.get(orderId(request.params.id)));
  });

  router.post("/orders/:id/close", async (request, response) => {
    response.json(await service.close(orderId(request.params.id)));
  });

  return router;
}
