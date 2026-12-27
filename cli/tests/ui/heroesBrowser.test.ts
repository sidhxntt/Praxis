import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { verifyHero } from "../../scripts/ui/hero.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { TARGETS } from "../../scripts/ui/matrix.mjs";

/*
 * Every landing-page template as a user gets it: generated, built for
 * production, served and opened in Chromium at a desktop (1440×900) and a phone
 * (390×844) size, with the checks of `npm run ui:hero -- check <id>`: no
 * console error or failed request, no serious or critical axe violation, LCP
 * and CLS inside their budgets, no sideways scroll, the headline in the
 * server-rendered HTML, and the project's own lint and tests.
 *
 * It builds one project per template and target, so it runs only when asked:
 *
 *   PRAXIS_HERO_BROWSER=next-ts,vite-ts npx vitest run tests/ui/heroesBrowser.test.ts
 *
 * PRAXIS_HERO_BROWSER_STYLES=omni,void narrows the templates. Results go to
 * PRAXIS_HERO_BROWSER_REPORT (default: heroes-browser.json in the temporary
 * folder). CI runs it in .github/workflows/heroes-browser.yml.
 */
const requested = (process.env.PRAXIS_HERO_BROWSER ?? "").split(",").map((value) => value.trim()).filter(Boolean);
const targets = requested.map((id) => {
  const target = (TARGETS as Array<{ id: string }>).find((item) => item.id === id);
  if (!target) throw new Error(`PRAXIS_HERO_BROWSER: unknown target "${id}"`);
  return target;
});
const styles = (process.env.PRAXIS_HERO_BROWSER_STYLES ?? "").split(",").filter(Boolean);
const STYLES = styles.length ? UI_STYLE_IDS.filter((id) => styles.includes(id)) : [...UI_STYLE_IDS];

describe.skipIf(requested.length === 0)("landing-page templates in a browser", () => {
  const results: Array<{ target: string; viewport: string; problems: string[] }> = [];
  let root: string;
  beforeAll(async () => { root = await mkdtemp(path.join(os.tmpdir(), "praxis-templates-")); });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
    const report = process.env.PRAXIS_HERO_BROWSER_REPORT ?? path.join(os.tmpdir(), "heroes-browser.json");
    await writeFile(report, `${JSON.stringify(results, null, 2)}\n`);
  });

  it.each(STYLES)("%s", async (style) => {
    const measured = await verifyHero(style, targets, root, { diff: false });
    results.push(...measured.map((result: object) => ({ style, ...result })));
    expect(measured.flatMap((result: (typeof results)[number]) => result.problems.map((problem) => `${result.target} ${result.viewport}: ${problem}`))).toEqual([]);
  }, 30 * 60_000);
});
