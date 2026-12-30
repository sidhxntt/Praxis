import { rename } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GIN } from "../../../../src/adopt/stacks/gin/index";
import type { LogicReport } from "../../../../src/adopt/logic";
import type { GinState } from "../../../../src/adopt/stacks/gin/state";
import { validateConfig } from "../../../../src/config/schema";
import type { Tree } from "../../../../src/lifecycle/tree";
import { cleanupScratch, commit, git, read, write } from "../../helpers";
import { adoptedByHand } from "./handAdopted";

/*
 * What the comparison says about business logic, on the flat Gin API adopted
 * by hand: nothing of weight for a faithful move, and the place for every
 * change somebody plants in it.
 */

afterAll(cleanupScratch);

let root: string;
let state: GinState;
let foundation: Tree;
let good: string;

const compare = async (): Promise<LogicReport> => GIN.compare(root, state, foundation);
const lines = (report: LogicReport) => report.functions.flatMap((item) => item.differences.map(({ kind, before, after }) => `${item.name} | ${kind} | ${before ?? "(new)"} | ${after ?? "(gone)"}`));

beforeAll(async () => {
  const adopted = await adoptedByHand();
  root = adopted.root;
  commit(root, "adopted");
  good = git(root, "rev-parse", "HEAD").trim();
  state = { ...adopted.state, startCommit: git(root, "rev-parse", "main").trim() };
  foundation = (await GIN.plan(root, validateConfig(state.config), adopted.detected, state)).tree;
}, 120_000);

/** What the report has for this change that it does not have without it. */
async function planted(files: Record<string, [string, string] | null>): Promise<string[]> {
  git(root, "reset", "--quiet", "--hard", good);
  const before = lines(await compare());
  for (const [file, change] of Object.entries(files)) {
    if (change === null) await write(root, { [file]: null });
    else {
      const text = await read(root, file);
      expect(text.split(change[0]).length, `${file}: ${change[0]}`).toBeGreaterThan(1);
      await write(root, { [file]: text.replace(change[0], () => change[1]) });
    }
  }
  commit(root);
  return lines(await compare()).filter((line) => !before.includes(line));
}

describe("a faithful move", () => {
  it("has no condition, calculation, query, number or text that is gone or changed", async () => {
    git(root, "reset", "--quiet", "--hard", good);
    const report = await compare();
    expect(report.unread).toEqual([]);
    expect(report.compared).toBeGreaterThan(25);
    expect(report.same).toBeGreaterThan(3);
    // What is left is wiring: how the server is started, and messages of the log.
    const found = lines(report);
    const own = found.filter((line) => !line.startsWith("main | "));
    expect(own.filter((line) => /\| (condition|calculation|query|field|number|call) \|/.test(line)), found.join("\n")).toEqual([
      // One function answers every refusal now.
      "fail | condition | (new) | !errors.As(err, &refusal)",
    ]);
    expect(own, found.join("\n")).toHaveLength(2);
  });
});

describe("a change of business logic", () => {
  const SERVICE = "internal/modules/loans/service.go";
  it.each<[string, Record<string, [string, string] | null>, RegExp]>([
    ["a condition", { [SERVICE]: ["open >= maxOpenLoans", "open > maxOpenLoans"] }, /POST \/api\/tools\/:id\/loans \| condition \| open >= maxOpenLoans \| open > maxOpenLoans/],
    ["a condition that is gone", { [SERVICE]: ['|| (loan.MemberID != member.ID && member.Role != "admin")', ""] }, /POST \/api\/loans\/:id\/return \| condition \| .*(MemberID|Role).* \| \(gone\)/],
    ["a check with the other operator", { [SERVICE]: ['loan.MemberID != member.ID && member.Role != "admin"', 'loan.MemberID != member.ID || member.Role != "admin"'] }, /POST \/api\/loans\/:id\/return \| condition \| .*with &&.*with \|\|/],
    ["a constant", { [SERVICE]: ["maxOpenLoans = 3", "maxOpenLoans = 5"] }, /maxOpenLoans \| calculation \| maxOpenLoans = 3 \| maxOpenLoans = 5/],
    ["a calculation", { "internal/modules/loans/fees.go": ["return days * daily", "return days * daily / 2"] }, /Late \| calculation \| days \* daily \| /],
    ["a limit in a calculation", { "internal/modules/loans/fees.go": ["Grace = 12 * time.Hour", "Grace = 36 * time.Hour"] }, /Grace \| calculation \| 12 \* time\.Hour[\s\S]*36 \* time\.Hour/],
    ["a query", { "internal/modules/loans/repository.go": ["WHERE $1 = '' OR member_id::text = $1", "WHERE member_id::text = $1"] }, /Store\.Loans \| text \| .*\$1 = '' OR member_id/],
    ["a query's order", { "internal/modules/tools/repository.go": ["ORDER BY t.created_at DESC, t.id", "ORDER BY t.id"] }, /Store\.Tools \| text \| .*ORDER BY t\.created_at DESC/],
    ["a message", { "internal/modules/loans/errors.go": ["give a tool back first", "return a tool first"] }, /POST \/api\/tools\/:id\/loans \| text \| .*give a tool back first/],
    ["a status", { "internal/modules/tools/errors.go": ["http.StatusNotFound", "http.StatusGone"] }, /\| (text|number) \| .*404.*410/],
    ["a rule of a field", { "internal/modules/members/dto.go": ["required,min=6", "required,min=4"] }, /credentials \| text \| .*min=6.*min=4/],
    ["the name of a field", { "internal/modules/tools/dto.go": ['json:"dailyFee" binding', 'json:"daily_fee" binding'] }, /dailyFee/],
    ["a default", { "internal/modules/loans/handler.go": ["defaultDays = 7", "defaultDays = 14"] }, /defaultDays \| calculation \| defaultDays = 7 \| defaultDays = 14/],
    ["a check that no longer stands before a route", { "internal/modules/tools/module.go": ['signedIn, admin, h.add', "signedIn, h.add"] }, /POST \/api\/tools \| (condition|call) \| .*requireRole/i],
    ["a role that may do more", { "cmd/api/routes.go": ['RequireRole("admin")', 'RequireRole("member")'] }, /POST \/api\/tools \| (condition|text) \| .*admin/],
    ["a function nobody calls any more", { "internal/modules/loans/service.go": ["	fee := Late(loan.DueAt, now, tool.DailyFee)\n", "	fee := 0\n	_ = tool\n"] }, /Late/],
    ["two effects in another order", { "internal/modules/members/service.go": ['	_, _ = rand.Read(token)\n	if err := s.store.AddSession(ctx, hash(hex.EncodeToString(token)), member.ID); err != nil {\n		return "", Member{}, errSession\n	}\n', '	if err := s.store.AddSession(ctx, hash(hex.EncodeToString(token)), member.ID); err != nil {\n		return "", Member{}, errSession\n	}\n	_, _ = rand.Read(token)\n'] }, /POST \/api\/login \| order \| Read\(\) before AddSession\(\) \| AddSession\(\) before Read\(\)/],
    ["a new condition", { "internal/modules/tools/service.go": ["	tool, err := s.store.Get(ctx, id)\n", '	if len(id) > 36 {\n		return Tool{}, errNoSuchTool\n	}\n	tool, err := s.store.Get(ctx, id)\n'] }, /condition \| \(new\) \| len\(id\) > 36/],
  ])("%s is on the list", async (_name, files, expected) => {
    const found = await planted(files);
    expect(found.join("\n")).toMatch(expected);
  }, 60_000);

  it("a check that is gone from the second of two routes with one handler is", async () => {
    git(root, "switch", "--quiet", "--detach", state.startCommit);
    const router = await read(root, "internal/api/router.go");
    await write(root, { "internal/api/router.go": router.replace('	members.GET("/loans", a.listLoans)\n', '	members.GET("/loans", a.listLoans)\n	members.GET("/shelf", requireRole("admin"), a.listLoans)\n') });
    commit(root, "a second address");
    const start = git(root, "rev-parse", "HEAD").trim();
    const found = async (line: string) => {
      git(root, "checkout", "--quiet", good, "--", ".");
      await write(root, { "internal/modules/loans/module.go": (await read(root, "internal/modules/loans/module.go")).replace(/(\tapi\.GET\("\/loans", (.*?)h\.list\)\n)/, (_all, first: string) => `${first}${line}`), "internal/api": null, "internal/store": null, "internal/fees": null, "cmd/server": null });
      commit(root);
      return (await GIN.compare(root, { ...state, startCommit: start }, foundation)).functions.filter((item) => item.name === "GET /api/shelf").flatMap((item) => item.differences.map((difference) => difference.before ?? "")).join("\n");
    };
    expect(await found('	api.GET("/shelf", signedIn, members.RequireRole("admin"), h.list)\n')).toBe("");
    expect(await found('	api.GET("/shelf", signedIn, h.list)\n')).toMatch(/requireRole/i);
  }, 240_000);

  it("a function that only has another name now is not, nor what calls it; one that also decides otherwise is", async () => {
    const service = "internal/modules/loans/service.go";
    const old = "\n// mayTake says who may take a tool.\nfunc mayTake(role string, open int) bool {\n	if role == \"admin\" {\n		return true\n	}\n	return open < 3 && role != \"guest\"\n}\n\nfunc check(role string) error {\n	if !mayTake(role, 2) {\n		return errNoSuchLoan\n	}\n	return nil\n}\n";
    git(root, "switch", "--quiet", "--detach", good);
    await write(root, { [service]: (await read(root, service)) + old });
    commit(root, "a rule");
    const start = git(root, "rev-parse", "HEAD").trim();
    const found = async (text: string) => {
      await write(root, { [service]: git(root, "show", `${good}:${service}`) + text });
      commit(root);
      return lines(await GIN.compare(root, { ...state, startCommit: start }, foundation)).join("\n");
    };
    const moved = old.replace(/mayTake/g, "CanTake");
    expect(await found(moved)).toBe("");
    expect(await found(moved.replace("open < 3", "open < 4"))).toContain("open < 4");
  }, 240_000);

  it("a file the program is built with is on the list when its words change, and not when it moves", async () => {
    git(root, "switch", "--quiet", "--detach", state.startCommit);
    await write(root, { "internal/api/texts/reminder.txt": "Bring it back.\n", "internal/api/texts.go": 'package api\n\nimport _ "embed"\n\n//go:embed texts/*.txt\nvar reminder string\n' });
    commit(root, "a text");
    const start = git(root, "rev-parse", "HEAD").trim();
    await write(root, { "internal/modules/loans/texts/x": "" });
    await rename(path.join(root, "internal/api/texts/reminder.txt"), path.join(root, "internal/modules/loans/texts/reminder.txt"));
    commit(root);
    const names = async () => (await GIN.compare(root, { ...state, startCommit: start }, foundation)).functions.map((item) => item.name);
    expect(await names()).not.toContain("internal/api/texts/reminder.txt");
    await write(root, { "internal/modules/loans/texts/reminder.txt": "Please bring it back.\n" });
    commit(root);
    const report = await GIN.compare(root, { ...state, startCommit: start }, foundation);
    expect(report.functions.find((item) => item.name === "internal/api/texts/reminder.txt")).toMatchObject({ after: { file: "internal/modules/loans/texts/reminder.txt" }, differences: [{ kind: "text", before: "Bring it back.", after: "Please bring it back." }] });
  }, 60_000);
});
