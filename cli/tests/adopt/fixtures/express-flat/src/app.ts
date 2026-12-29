import express from "express";
import { errorHandler } from "./errors.js";
import ordersRouter from "./routes/orders.js";
import { router as users } from "./routes/users.js";
import { signToken } from "./auth.js";
import { prisma } from "./db.js";

export const app = express();
app.use(express.json());

app.get("/health", (_req, res) => {
  res.send("ok");
});

app.post("/api/login", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { email: String(req.body?.email) } });
  if (!user) return void res.status(401).json({ error: "unknown user" });
  res.json({ token: signToken(user.id) });
});

app.use("/api/users", users);
app.use("/api/orders", ordersRouter);
app.use(errorHandler);
