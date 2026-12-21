// @vitest-environment node
// Every Praxis architecture rule accepts the template's own patterns and
// fails on a deliberately bad example, with the rule name and the fix.
import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import praxis from "../eslint-rules/praxis-convex.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: "latest", sourceType: "module" },
});

const file = (relative: string) => `/project/convex/${relative}`;

tester.run("praxis/function-contract", praxis.rules["function-contract"]!, {
  valid: [
    {
      filename: file("notes/queries.ts"),
      code: `
// @praxis:auth user
export const list = query({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return null;
  },
});`,
    },
    {
      filename: file("notes/internal.ts"),
      code: `export const run = internalMutation({ args: {}, returns: v.null(), handler: async () => null });`,
    },
    {
      filename: file("http.ts"),
      code: `
// @praxis:auth webhook
http.route({
  path: "/hook",
  method: "POST",
  handler: httpAction(async (ctx, request) =>
    handleHttp(ctx, request, "hook", async () => {
      await verifyWebhookSecret(request, secret);
      return json({});
    }),
  ),
});
// @praxis:auth public liveness probe
http.route({ path: "/health", method: "GET", handler: httpAction(async () => new Response("ok")) });`,
    },
  ],
  invalid: [
    {
      name: "public function without an auth helper call first",
      filename: file("notes/queries.ts"),
      code: `
// @praxis:auth user
export const list = query({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const rows = await loadRows(ctx);
    await requireUser(ctx);
    return rows;
  },
});`,
      errors: [{ messageId: "helperNotFirst" }],
    },
    {
      name: "public function without a marker",
      filename: file("notes/mutations.ts"),
      code: `export const create = mutation({ args: {}, returns: v.null(), handler: async (ctx) => { await requireUser(ctx); return null; } });`,
      errors: [{ messageId: "missingMarker" }],
    },
    {
      name: "function without args and returns validators",
      filename: file("notes/mutations.ts"),
      code: `
// @praxis:auth user
export const create = mutation({ handler: async (ctx) => { await requireUser(ctx); } });
export const sync = internalMutation({ args: {}, handler: async () => null });`,
      errors: [{ messageId: "missingValidators" }, { messageId: "missingValidators" }],
    },
    {
      name: "public marker without a reason",
      filename: file("notes/queries.ts"),
      code: `
// @praxis:auth public
export const count = query({ args: {}, returns: v.number(), handler: async () => 0 });`,
      errors: [{ messageId: "publicWithoutReason" }],
    },
    {
      name: "webhook route that does work before verifying",
      filename: file("http.ts"),
      code: `
// @praxis:auth webhook
http.route({
  path: "/hook",
  method: "POST",
  handler: httpAction(async (ctx, request) =>
    handleHttp(ctx, request, "hook", async () => {
      const body = await request.json();
      await verifyWebhookSecret(request, secret);
      return json(body);
    }),
  ),
});`,
      errors: [{ messageId: "helperNotFirst" }],
    },
    {
      name: "HTTP route without a marker",
      filename: file("http.ts"),
      code: `http.route({ path: "/x", method: "GET", handler: httpAction(async () => new Response("x")) });`,
      errors: [{ messageId: "missingMarker" }],
    },
  ],
});

tester.run("praxis/no-db-outside-handler", praxis.rules["no-db-outside-handler"]!, {
  valid: [{ filename: file("notes/queries.ts"), code: `export const x = async (ctx) => await listNotes(ctx);` }],
  invalid: [
    {
      name: "ctx.db in a transport file",
      filename: file("notes/queries.ts"),
      code: `export const x = async (ctx) => await ctx.db.query("notes").take(10);`,
      errors: [{ messageId: "dbOutsideHandler" }],
    },
  ],
});

tester.run("praxis/no-db-in-actions", praxis.rules["no-db-in-actions"]!, {
  valid: [
    {
      filename: file("notes/handler.ts"),
      code: `export async function load(ctx) { return await ctx.db.get("notes", id); }`,
    },
  ],
  invalid: [
    {
      name: "ctx.db in actions.ts",
      filename: file("notes/actions.ts"),
      code: `export const run = action({ args: {}, returns: v.null(), handler: async (ctx) => { await ctx.db.get("notes", id); return null; } });`,
      errors: [{ messageId: "dbInAction" }],
    },
    {
      name: "ctx.db inside an internalAction in any file",
      filename: file("notes/internal.ts"),
      code: `export const run = internalAction({ args: {}, returns: v.null(), handler: async (ctx) => { await ctx.db.get("notes", id); return null; } });`,
      errors: [{ messageId: "dbInAction" }],
    },
  ],
});

tester.run("praxis/no-cross-feature-imports", praxis.rules["no-cross-feature-imports"]!, {
  valid: [
    { filename: file("orders/handler.ts"), code: `import { loadOwnedNote } from "../notes/handler";` },
    { filename: file("orders/queries.ts"), code: `import { requireUser } from "../_shared/auth"; import { api } from "../_generated/api";` },
    { filename: file("http.ts"), code: `import { parseReviewEvent } from "./notes/handler";` },
  ],
  invalid: [
    {
      name: "a feature importing another feature's transport file",
      filename: file("orders/handler.ts"),
      code: `import { list } from "../notes/queries";`,
      errors: [{ messageId: "crossFeature" }],
    },
    {
      name: "a root file importing a feature's internals",
      filename: file("http.ts"),
      code: `import { applyReviewResult } from "./notes/internal";`,
      errors: [{ messageId: "crossFeature" }],
    },
    {
      name: "_shared importing a feature",
      filename: file("_shared/config.ts"),
      code: `import { noteView } from "../notes/handler";`,
      errors: [{ messageId: "sharedImportsFeature" }],
    },
  ],
});
