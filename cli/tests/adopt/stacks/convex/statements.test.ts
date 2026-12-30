import { describe, expect, it } from "vitest";
import type { LogicReport } from "../../../../src/adopt/logic";
import { withStatements } from "../../../../src/adopt/stacks/convex/statements";
import type { Tree } from "../../../../src/lifecycle/tree";

/*
 * Every statement of the old code must be in the new. The comparison by facts
 * (logic.test.ts) lets these edits pass; a move that changes nothing must not
 * be listed, however it is formatted.
 */

const EMPTY: LogicReport = { compared: 0, same: 0, moved: 0, functions: [], unread: [] };

const OLD = {
  "convex/lib/pages.ts": "export const PAGE = 25;\nexport const LOANS = 40;\n",
  "convex/tools.ts": `
import { v } from "convex/values";
import { z } from "zod";
import { memberMutation, memberQuery } from "./lib/members";
import { PAGE } from "./lib/pages";
import { check as checkFee } from "./lib/fees";

export const add = memberMutation({
  args: { name: z.string(), fee: z.number().int().max(40) },
  handler: async (ctx, args) => {
    checkFee(args.fee);
    return await ctx.db.insert("tools", {
      memberId: ctx.memberId,
      name: args.name,
      fee: args.fee,
      retired: false,
      lent: 0,
    });
  },
});

export const list = memberQuery({
  args: { from: v.number() },
  handler: (ctx, { from }) =>
    ctx.db
      .query("tools")
      .withIndex("by_member_date", (q) => q.eq("memberId", ctx.memberId).gte("date", from))
      .order("desc")
      .take(PAGE),
});

export const remove = memberMutation({
  args: { id: v.id("tools") },
  handler: async (ctx, args) => {
    const tool = await ctx.db.get(args.id);
    if (!tool) throw new Error("Not found");
    requireOwner(ctx.memberId, tool);
    await ctx.db.delete(args.id);
  },
});
`,
};

const REGISTERED = `
import { v } from "convex/values";
import { z } from "zod";
import { memberMutation, memberQuery } from "./_shared/members";
import { addTool, listTools, removeTool } from "./tools/handler";

export const add = memberMutation({
  args: { name: z.string(), fee: z.number().int().max(40) },
  handler: (ctx, args) => addTool(ctx, args),
});
export const list = memberQuery({ args: { from: v.number() }, handler: listTools });
export const remove = memberMutation({
  args: { id: v.id("tools") },
  handler: (ctx, args) => removeTool(ctx, ctx.memberId, args),
});
`;
const HANDLER = `
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { check } from "../_shared/fees";
import { PAGE } from "../_shared/pages";

type New = { name: string; fee: number };

export async function addTool(ctx: MemberCtx, args: New): Promise<Id<"tools">> {
  check(args.fee);
  return ctx.db.insert("tools", { memberId: ctx.memberId, name: args.name, fee: args.fee, retired: false, lent: 0 });
}

export function listTools(
  ctx: MemberQueryCtx,
  { from }: { from: number },
): Promise<Doc<"tools">[]> {
  return ctx.db.query("tools").withIndex("by_member_date", (q) => q.eq("memberId", ctx.memberId).gte("date", from)).order("desc").take(PAGE);
}

export async function removeTool(ctx: MutationCtx, memberId: string, { id }: { id: Id<"tools"> }) {
  const tool = await ctx.db.get(id);
  if (!tool)
    throw new Error("Not found");
  requireOwner(memberId, tool);
  await ctx.db.delete(id);
}
`;
const NOW = { "convex/_shared/pages.ts": OLD["convex/lib/pages.ts"], "convex/tools.ts": REGISTERED, "convex/tools/handler.ts": HANDLER };

const files = (given: Record<string, string>) => new Map(Object.entries(given));
const list = (now: Record<string, string>, old: Record<string, string> = OLD, foundation: Tree = new Map(), report = EMPTY) =>
  withStatements(report, files(old), files(now), foundation, (file) => /\.tsx?$/.test(file));
const lines = (report: LogicReport) => report.functions.flatMap((item) => item.differences.map(({ kind, before, after }) => `${item.name}: ${kind} ${before} -> ${after}`));
const edited = (file: keyof typeof NOW, from: string, to: string) => {
  expect(NOW[file].split(from)).toHaveLength(2);
  return lines(list({ ...NOW, [file]: NOW[file].replace(from, () => to) }));
};

describe("a move that changes nothing", () => {
  it("lists nothing: other files, names of arguments, types, formatting, a direct handler, an import under another name", () => {
    expect(lines(list(NOW))).toEqual([]);
  });

  it("knows a handler that is given to its builder directly", () => {
    const old = { "convex/a.ts": 'export default query(async (ctx) => (await ctx.db.query("tools").collect()).length);\n' };
    const now = (table: string) => ({ "convex/a.ts": "export default query((ctx) => countTools(ctx));\n", "convex/a/handler.ts": `export const countTools = async (ctx: QueryCtx) => (await ctx.db.query("${table}").collect()).length;\n` });
    expect(lines(list(now("tools"), old))).toEqual([]);
    expect(lines(list(now("loans"), old))).toEqual([expect.stringMatching(/^default: statement .*"tools".* -> .*"loans"/)]);
  });

  it("lists one function that was written twice, and is once now, not at all", () => {
    const helper = "\nfunction half(fee: number) {\n  const part = fee / 2;\n  return part;\n}\n";
    expect(lines(list({ ...NOW, "convex/_shared/half.ts": helper }, { ...OLD, "convex/a.ts": helper, "convex/b.ts": helper }))).toEqual([]);
  });

  it("does not list what Praxis writes, also after the project's formatter", () => {
    const text = "export const same = (a: number[], b: number[]) => {\n  let sum = 0;\n  for (let i = 0; i < a.length; i += 1) sum |= a[i]! ^ b[i]!;\n  return sum === 0 && a.length === b.length;\n};\n";
    const formatted = text.replace(" sum |=", "\n    sum |=").replace("return sum === 0 && a.length === b.length;", "return (\n    sum === 0 &&\n    a.length === b.length\n  );");
    const foundation: Tree = new Map([["convex/_shared/same.ts", { contents: Buffer.from(text), executable: false }]]);
    const facts: LogicReport = { ...EMPTY, functions: [{ name: "same", before: null, after: { file: "convex/_shared/same.ts", line: 1 }, differences: [{ kind: "calculation", before: null, after: "sum |= a[i]", file: "convex/_shared/same.ts", line: 4, elsewhere: null }] }] };
    expect(lines(list({ ...NOW, "convex/_shared/same.ts": formatted }, OLD, foundation, facts))).toEqual([]);
  });

  it("takes process.env and Convex's env for the same", () => {
    expect(lines(list({ "convex/_shared/config.ts": 'export const site = env.SITE ?? "none";\n' }, { "convex/auth.ts": 'const site = process.env.SITE ?? "none";\n' }))).toEqual([]);
  });
});

describe("an edit of what a function does", () => {
  it.each<[string, keyof typeof NOW, string, string, RegExp]>([
    ["a constant with a value used elsewhere", "convex/_shared/pages.ts", "PAGE = 25", "PAGE = 40", /PAGE: statement .*PAGE = 25 -> .*PAGE = 40/],
    ["another index", "convex/tools/handler.ts", "by_member_date", "by_date", /by_member_date.* -> .*by_date/],
    ["another table", "convex/tools/handler.ts", 'query("tools")', 'query("loans")', /query\("loans"\)/],
    ["another field in a range", "convex/tools/handler.ts", 'q.eq("memberId"', 'q.eq("ownerId"', /"ownerId"/],
    ["another bound", "convex/tools/handler.ts", ".gte(", ".gt(", /\.gt\("date"/],
    ["another order", "convex/tools/handler.ts", '"desc"', '"asc"', /order\("asc"\)/],
    ["an owner the caller names", "convex/tools/handler.ts", "memberId: ctx.memberId", "memberId: args.memberId", /memberId: ctx\.memberId -> memberId: args\.memberId/],
    ["an owner the caller names, where the function is called", "convex/tools.ts", "removeTool(ctx, ctx.memberId, args)", "removeTool(ctx, args.memberId, args)", /removeTool\(ctx, args\.memberId, args\)/],
    ["a value in a call", "convex/tools/handler.ts", "fee: args.fee,", "fee: Math.trunc(args.fee),", /fee: args\.fee -> fee: Math\.trunc\(args\.fee\)/],
    ["another value", "convex/tools/handler.ts", "name: args.name", "name: args.title", /name: args\.name -> name: args\.title/],
    ["a field that is gone", "convex/tools/handler.ts", ", retired: false", "", /statement retired: false -> null/],
    ["a check that is gone", "convex/tools/handler.ts", "  requireOwner(memberId, tool);\n", "", /statement requireOwner\(ctx\.memberId, tool\) -> null/],
    ["a new condition", "convex/tools/handler.ts", "  await ctx.db.delete(id);", "  if (tool.retired) return;\n  await ctx.db.delete(id);", /null -> if \(tool\.retired\)/],
    ["the order of two statements", "convex/tools/handler.ts", "  requireOwner(memberId, tool);\n  await ctx.db.delete(id);\n", "  await ctx.db.delete(id);\n  requireOwner(memberId, tool);\n", /order requireOwner\(ctx\.memberId, tool\) -> await ctx\.db\.delete\(id\)/],
    ["a Zod rule in the arguments", "convex/tools.ts", "name: z.string()", "name: z.string().max(40)", /z\.string\(\)\.max\(40\)/],
    ["another builder", "convex/tools.ts", "export const remove = memberMutation", "export const remove = mutation", /remove = memberMutation.* -> .*remove = mutation/],
  ])("%s is listed", (_name, file, from, to, expected) => {
    const found = edited(file, from, to);
    expect(found.join("\n")).toMatch(expected);
    expect(found.length).toBeLessThanOrEqual(3);
  });

  it("is shown beside what it was, not beside something that looks like it now", () => {
    const old = { "convex/a.ts": "const FIRST = 50;\nconst SECOND = 100;\n" };
    expect(lines(list({ "convex/a.ts": "const FIRST = 40;\nconst SECOND = 50;\n" }, old)).sort()).toEqual(["FIRST: statement const FIRST = 50 -> const FIRST = 40", "SECOND: statement const SECOND = 100 -> const SECOND = 50"]);
  });

  it("is listed once, when the comparison by facts has it", () => {
    const facts: LogicReport = { ...EMPTY, functions: [{ name: "PAGE", before: { file: "convex/lib/pages.ts", line: 1 }, after: { file: "convex/_shared/pages.ts", line: 1 }, differences: [{ kind: "number", before: "PAGE: 25", after: "PAGE: 40", file: "convex/_shared/pages.ts", line: 1, elsewhere: null }] }] };
    expect(lines(list({ ...NOW, "convex/_shared/pages.ts": "export const PAGE = 40;\nexport const LOANS = 40;\n" }, OLD, new Map(), facts))).toEqual(["PAGE: number PAGE: 25 -> PAGE: 40"]);
  });

  it("does not repeat what may be a key", () => {
    const key = ["sk12", "34567890", "abcdefgh"].join("");
    const found = lines(list({ "convex/a.ts": `export const KEY = "${key}x";\n` }, { "convex/a.ts": `export const KEY = "${key}";\n` })).join();
    expect(found).toContain("KEY = \"sk12… (20 characters)\"");
    expect(found).not.toContain(key);
  });

  it("reads anything without failing", () => {
    for (const text of ["", "}}}", "export const = (", "const a = {{{", "`${", "class A { static { x } #p = 1; get y() { return 1 } }", "if (", "else else", "async", "function", "export default async function* () { yield 1 }", "a => b => c", "x = <T,>(y: T) => y", "do { a() } while (b)", "label: for (;;) break label"]) {
      expect(() => list({ "convex/a.ts": text }, { "convex/a.ts": `${text} ` })).not.toThrow();
      expect(lines(list({ "convex/a.ts": text }, { "convex/a.ts": `${text} ` }))).toEqual([]);
    }
  });
});
