import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";

const http = httpRouter();

http.route({
  path: "/status",
  method: "GET",
  handler: httpAction(async () => Response.json({ open: true })),
});

http.route({
  path: "/hooks/box",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    if (request.headers.get("x-box-key") !== process.env.HOOK_SECRET) return new Response("no", { status: 403 });
    const { toolId } = await request.json();
    const found = await ctx.runMutation(internal.loans.putInBox, { toolId });
    return Response.json({ found }, { status: found ? 200 : 404 });
  }),
});

export default http;
