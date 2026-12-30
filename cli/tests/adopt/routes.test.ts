import { describe, expect, it } from "vitest";
import { routeOf, routePattern } from "../../src/adopt/routes";
import { findRoutes } from "../../src/adopt/stacks/express/routes";

const found = (files: Record<string, string>) => {
  const { routes, unmounted } = findRoutes(new Map(Object.entries(files)));
  return { routes: routes.map((route) => `${route.method} ${route.path}`), unmounted: unmounted.map((route) => `${route.method} ${route.path}`) };
};

describe("findRoutes", () => {
  it("follows factories, index files, nested routers and prefixes", () => {
    expect(found({
      "src/app.ts": `
        import express, { type Express } from "express";
        import { createApi } from "./api/index.js";
        import admin from "./admin";
        export function createApp(deps: Deps): Express {
          const app = express();
          app.use(express.json(), helmet());
          app.use("/api/v2", limit({ max: 5 }), createApi(deps));
          app.use("/admin", admin);
          app.get(["/", "/home"], home);
          return app;
        }`,
      "src/api/index.ts": `
        import { Router } from "express";
        import { teams as teamRoutes } from "./teams.ts";
        export const createApi = (deps: Deps): Router => {
          const router: Router = Router({ mergeParams: true });
          router.use("/teams", teamRoutes);
          router.patch("/me", auth, (req, res) => { res.json({ a: ")" }); });
          return router;
        };`,
      "src/api/teams.ts": `
        import express from "express";
        export const teams = express.Router();
        teams.get("/:id/members{/:member}", list);
        teams.all("/ping", ping);`,
      "src/admin.ts": `
        import { Router } from "express";
        const router = Router();
        router.route("/jobs/*path")
          .get((req, res) => { const a = 1; res.json(a); })
          // .put(gone)
          .delete(remove);
        export default router;`,
    })).toEqual({
      routes: ["GET /", "DELETE /admin/jobs/*path", "GET /admin/jobs/*path", "PATCH /api/v2/me", "GET /api/v2/teams/:id/members{/:member}", "ALL /api/v2/teams/ping", "GET /home"],
      unmounted: [],
    });
  });

  it("follows a function that is handed the app", () => {
    expect(found({
      "src/main.ts": 'import express from "express";\nimport { registerUsers } from "./users.js";\nconst app = express();\nregisterUsers(app, db);\n',
      "src/users.ts": 'import type { Express } from "express";\nexport function registerUsers(app: Express, db: Db) {\n  app.get("/users", (q, s) => s.json([]));\n}\n',
    }).routes).toEqual(["GET /users"]);
  });

  it("does not take other calls for routes", () => {
    expect(found({
      "src/a.ts": 'import express from "express";\nconst app = express();\n// app.get("/commented", x);\n/* app.get("/also", x); */\nconst v = cache.get("/key", 1); app.get("title"); map.app.get("/x", y);\nconst s = "app.get(\'/text\', x)";\n',
    })).toEqual({ routes: [], unmounted: [] });
  });

  it("ends on routers that mount each other", () => {
    expect(found({ "a.ts": 'const app = express();\nconst r = Router();\napp.use("/r", r);\nr.use("/again", r);\nr.get("/x", y);\n' }).routes).toEqual(["GET /r/x"]);
  });
});

describe("routeOf", () => {
  const routes = [{ method: "GET", path: "/orders/:id" }, { method: "GET", path: "/orders/stats" }, { method: "ALL", path: "/files/*path" }, { method: "GET", path: "/" }];

  it("finds the most specific route a request belongs to", () => {
    expect(routeOf(routes, "GET", "/orders/stats")?.path).toBe("/orders/stats");
    expect(routeOf(routes, "GET", "/orders/7/")?.path).toBe("/orders/:id");
    expect(routeOf(routes, "HEAD", "/orders/7")?.path).toBe("/orders/:id");
    expect(routeOf(routes, "DELETE", "/files/a/b.txt")?.path).toBe("/files/*path");
    expect(routeOf(routes, "GET", "/")?.path).toBe("/");
    expect(routeOf(routes, "POST", "/orders/7")).toBeUndefined();
    expect(routeOf(routes, "GET", "/orders/7/items")).toBeUndefined();
  });

  it("reads Express 5 patterns", () => {
    expect(routePattern("/teams/:id/members{/:member}").test("/teams/1/members")).toBe(true);
    expect(routePattern("/teams/:id/members{/:member}").test("/teams/1/members/2")).toBe(true);
    expect(routePattern("/a.b").test("/axb")).toBe(false);
  });
});
