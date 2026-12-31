import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ACTIVITY_DAYS, parseLog, readActivity } from "../../src/view/activity";
import { cleanupScratch, scratch } from "../lifecycle/helpers";

/** What praxiflow view reads from Git. */

const NOW = new Date("2026-06-30T12:00:00Z");

function git(root: string, args: string[], at = NOW): void {
  execFileSync("git", ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd: root,
    stdio: "ignore",
    env: { ...process.env, GIT_AUTHOR_DATE: at.toISOString(), GIT_COMMITTER_DATE: at.toISOString(), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
  });
}
async function commit(root: string, file: string, subject: string, at = NOW): Promise<void> {
  await mkdir(path.dirname(path.join(root, file)), { recursive: true });
  await writeFile(path.join(root, file), `${subject}\n`);
  git(root, ["add", "-A"]);
  git(root, ["commit", "-m", subject], at);
}
async function repository(): Promise<string> {
  const root = await scratch("praxis-activity-");
  git(root, ["init", "-b", "main"]);
  return root;
}
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

afterAll(cleanupScratch);

describe("view activity", () => {
  it("reads the commits of the period, newest first, with odd file names whole", async () => {
    const root = await repository();
    await commit(root, "old.ts", "too old", daysAgo(ACTIVITY_DAYS + 5));
    await commit(root, "src/a b.ts", "feat: first", daysAgo(3));
    await commit(root, "src/ünï.ts", 'fix: "second" <b>', daysAgo(1));
    await writeFile(path.join(root, "src/new file.ts"), "");
    await writeFile(path.join(root, "old.ts"), "changed");
    const activity = await readActivity(root, NOW);
    expect(activity).toMatchObject({ available: true, branch: "main", truncated: false, uncommitted: ["old.ts", "src/new file.ts"] });
    expect(activity.commits.map(({ subject, author, files }) => ({ subject, author, files }))).toEqual([
      { subject: 'fix: "second" <b>', author: "Ada", files: ["src/ünï.ts"] },
      { subject: "feat: first", author: "Ada", files: ["src/a b.ts"] },
    ]);
  });

  it("keeps to the project's folder in a larger repository", async () => {
    const top = await repository();
    await commit(top, "server/src/a.ts", "server", daysAgo(2));
    await commit(top, "website/b.ts", "website", daysAgo(1));
    await writeFile(path.join(top, "website/c.ts"), "");
    await writeFile(path.join(top, "server/d.ts"), "");
    const activity = await readActivity(path.join(top, "server"), NOW);
    expect(activity.commits.map((item) => item.files)).toEqual([["src/a.ts"]]);
    expect(activity.uncommitted).toEqual(["d.ts"]);
  });

  it("says why there is nothing to show", async () => {
    expect((await readActivity(await scratch("praxis-activity-"), NOW)).note).toMatch(/not in a Git repository/);
    expect((await readActivity(await repository(), NOW)).note).toMatch(/no commit yet/);
  });

  it("writes nothing in .git and runs no program the repository names", async () => {
    const root = await repository();
    await commit(root, "a.ts", "one", daysAgo(1));
    const marker = path.join(root, "ran");
    const hook = path.join(root, "hook.sh");
    await writeFile(hook, `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
    git(root, ["config", "core.fsmonitor", hook]);
    git(root, ["config", "log.showSignature", "true"]);
    git(root, ["config", "gpg.program", hook]);
    await writeFile(path.join(root, "a.ts"), "two");
    const index = (await stat(path.join(root, ".git/index"))).mtimeMs;
    const before = await readdir(path.join(root, ".git"));
    await readActivity(root, NOW);
    expect(existsSync(marker)).toBe(false);
    expect((await stat(path.join(root, ".git/index"))).mtimeMs).toBe(index);
    expect(await readdir(path.join(root, ".git"))).toEqual(before);
  });

  it("skips a record it cannot read", () => {
    expect(parseLog("\x01abc\0not a date\0Ada\0one\0")).toEqual([]);
    expect(parseLog("")).toEqual([]);
  });
});
