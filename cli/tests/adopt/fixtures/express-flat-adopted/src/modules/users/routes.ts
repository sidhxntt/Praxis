import { Router } from "express";
import { newUser } from "./schemas.js";
import type { UsersService } from "./service.js";
// @praxis:imports

/** GET /api/users: every user. POST /api/users: 201, 400 for a bad email, 409 for a taken one. */
export function createUsersRoutes(service: UsersService): Router {
  const router = Router();

  // @praxis:endpoints

  router.get("/users", async (_request, response) => {
    response.json(await service.list());
  });

  router.post("/users", async (request, response) => {
    response.status(201).json(await service.create(newUser(request.body)));
  });

  return router;
}
