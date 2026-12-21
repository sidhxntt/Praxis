// HTTP routes, served at the deployment's .convex.site URL. Each route
// carries an auth marker; a webhook verifies its caller before it reads the
// body or touches data. State changes go through internal mutations.
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { verifyWebhookSecret } from "./_shared/auth";
import { requireEnv } from "./_shared/config";
import { handleHttp, json, parseJson, readJsonText } from "./_shared/http";
import { enforceRateLimitFromAction } from "./_shared/rateLimit";
import { parseReviewEvent } from "./notes/handler";

const http = httpRouter();

// @praxis:auth public liveness probe: reads no data, calls nothing, returns a constant body
http.route({
  path: "/health",
  method: "GET",
  handler: httpAction(async (ctx, request) =>
    handleHttp(ctx, request, "http.health", async (requestId) => json({ status: "ok" }, { requestId })),
  ),
});

// @praxis:auth webhook
http.route({
  path: "/webhooks/review",
  method: "POST",
  handler: httpAction(async (ctx, request) =>
    handleHttp(ctx, request, "http.webhooks.review", async (requestId) => {
      await verifyWebhookSecret(request, requireEnv("WEBHOOK_SECRET"));
      const { ip } = await ctx.meta.getRequestMetadata();
      await enforceRateLimitFromAction(ctx, "webhooks.review", [ip ?? "unknown"]);
      const event = parseReviewEvent(parseJson(await readJsonText(request)));
      const result = await ctx.runMutation(internal.notes.internal.applyReviewResult, event);
      return json({ received: true, updated: result.updated }, { requestId });
    }),
  ),
});

// @praxis:routes

export default http;
