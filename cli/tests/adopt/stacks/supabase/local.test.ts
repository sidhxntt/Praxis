import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { withWorkspace } from "../../../../src/adopt/sandbox";
import { withStack } from "../../../../src/adopt/stacks/supabase/local";
import { cleanupScratch, read, repository, scratch, write } from "../../helpers";
import { PLANTS } from "./handAdopted";

/*
 * How adopt starts its own Supabase, with a small program in the place of the
 * CLI, which writes down what it was asked and what was in the folder.
 */

afterAll(cleanupScratch);

const CLI = `const fs = require("node:fs"), path = require("node:path");
const args = process.argv.slice(2), folder = args[args.indexOf("--workdir") + 1];
const log = path.join(__dirname, "log.json"), calls = fs.existsSync(log) ? JSON.parse(fs.readFileSync(log, "utf8")) : [];
calls.push({ args: args.slice(0, args.indexOf("--workdir")), files: fs.readdirSync(path.join(folder, "supabase")), config: fs.readFileSync(path.join(folder, "supabase/config.toml"), "utf8"), token: process.env.SUPABASE_ACCESS_TOKEN ?? null });
fs.writeFileSync(log, JSON.stringify(calls));
if (args[0] === "start") {
  const answers = JSON.parse(fs.readFileSync(path.join(__dirname, "starts.json"), "utf8"));
  const answer = answers[calls.filter((call) => call.args[0] === "start").length - 1];
  if (answer) { console.error(answer); process.exit(1); }
}
if (args[0] === "status") console.log(JSON.stringify({ API_URL: "http://127.0.0.1:1", ANON_KEY: "anon", SERVICE_ROLE_KEY: "service" }));
`;

async function start(starts: Array<string | null>, changes: Readonly<Record<string, string>> = {}) {
  const tools = await scratch();
  await write(tools, { "cli.cjs": CLI, "starts.json": JSON.stringify(starts) });
  const root = await repository(changes, { fixture: PLANTS });
  const outcome = await withWorkspace(async (workspace) => {
    const copy = await workspace.copy(root);
    return withStack(workspace, { copy, name: "plants", cli: [process.execPath, path.join(tools, "cli.cjs")], environment: {}, progress: () => undefined }, async () => "started");
  });
  return { outcome, calls: JSON.parse(await read(tools, "log.json")) as Array<{ args: string[]; files: string[]; config: string; token: string | null }> };
}

describe("adopt's own Supabase", () => {
  it("does not know the project a repository is linked to, nor the sign-in of the caller", async () => {
    process.env.SUPABASE_ACCESS_TOKEN = "sbp_of_the_caller";
    try {
      const { outcome, calls } = await start([null], { ".gitignore": ".env\n", "supabase/.temp/project-ref": "abcdefghijklmnopqrst", "supabase/.branches/_current_branch": "main" });
      expect(outcome).toBe("started");
      expect(calls.map((call) => call.args[0])).toEqual(["start", "status", "stop"]);
      expect(calls[0].files).toEqual(expect.arrayContaining(["config.toml", "functions", "migrations"]));
      for (const call of calls) expect({ hidden: call.files.filter((file) => /^\.(?:temp|branches)$/.test(file)), token: call.token }).toEqual({ hidden: [], token: null });
      expect(calls[0].config).not.toContain('project_id = "plants"');
    } finally {
      delete process.env.SUPABASE_ACCESS_TOKEN;
    }
  });

  it("tries once more when a container was not healthy in time, and then says what it may be", async () => {
    const slow = "supabase_realtime_x container is not ready: unhealthy";
    expect(await start([slow, null])).toMatchObject({ outcome: "started", calls: [{ args: expect.arrayContaining(["start"]) }, { args: ["stop", "--no-backup"] }, {}, { args: ["status", "-o", "json"] }, {}] });
    const { outcome, calls } = await start([slow, slow]);
    expect(outcome).toMatchObject({ findings: [{ rule: "adopt/start", message: expect.stringContaining("is not ready"), fix: expect.stringContaining("the computer is busy") }] });
    expect(calls.filter((call) => call.args[0] === "start")).toHaveLength(2);
  });

  it("does not try a migration that fails again", async () => {
    const { outcome, calls } = await start(['ERROR: relation "x" does not exist (SQLSTATE 42P01)']);
    expect(outcome).toMatchObject({ findings: [{ fix: expect.stringContaining("Never edit a migration that was applied") }] });
    expect(calls.filter((call) => call.args[0] === "start")).toHaveLength(1);
  });
});
