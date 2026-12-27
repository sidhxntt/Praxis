// Screenshots of a landing page at its five scroll stops, the same way every
// time: hero-start (the top), hero-end (the film's last frame, just before the
// hero scrolls away), about, features and pricing (where their navigation links
// land). A finished page (hero-lab) and its port are captured by the same code,
// so ui:hero can compare them pixel by pixel.
export const STOPS = ["hero-start", "hero-end", "about", "features", "pricing"];

export const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
];

/** The moment every capture is taken at (UTC): a page that shows the time or a date looks the same on every run. */
const NOW = "2026-01-15T10:30:00Z";

/** Opens a page ready to be captured: Math.random seeded, the clock's date stopped, film, pictures and fonts loaded. */
async function open(browser, url, viewport) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1, locale: "en-US", timezoneId: "UTC" });
  const page = await context.newPage();
  await page.addInitScript((now) => {
    // Only the date stands still: performance.now, timers and animation frames run, so films and entrances finish.
    const RealDate = Date;
    globalThis.Date = class extends RealDate {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
    let seed = 0x9e3779b9;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }, Date.parse(NOW));
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForLoadState("networkidle");
  return { context, page };
}

/** Waits until the scroll position has not moved for half a second. */
async function scrollSettled(page) {
  await page.evaluate(() => new Promise((resolve) => {
    let last = -1;
    let still = 0;
    const timer = setInterval(() => {
      still = scrollY === last ? still + 1 : 0;
      last = scrollY;
      if (still < 5) return;
      clearInterval(timer);
      resolve();
    }, 100);
  }));
}

/**
 * Where each stop is on this page, in whole pixels from the top: the links' own
 * targets, and the end of the pinned hero. A section may start at a fraction of
 * a pixel (a height in vw or svh); a scroll position between two pixels would
 * let the browser round it differently on the page and on its port.
 */
export async function findStops(browser, url, viewport) {
  const { context, page } = await open(browser, url, viewport);
  try {
    const stops = { "hero-start": 0 };
    stops["hero-end"] = await page.evaluate(() => {
      const hero = document.querySelector(".hero");
      if (!hero) throw new Error("the page has no .hero (the hero's scroll track)");
      return Math.max(0, Math.floor(hero.getBoundingClientRect().bottom + scrollY - innerHeight));
    });
    for (const id of ["about", "features", "pricing"]) {
      await page.evaluate((target) => {
        const link = document.querySelector(`nav a[href="#${target}"], a[href="#${target}"]`);
        if (!link) throw new Error(`the page has no link to #${target}`);
        link.click();
      }, id);
      await scrollSettled(page);
      stops[id] = await page.evaluate(() => Math.round(scrollY));
    }
    return stops;
  } finally {
    await context.close();
  }
}

/** { stop: PNG } for one page and size, scrolled down through `stops` the way a visitor would. */
export async function captureStops(browser, url, viewport, stops) {
  for (const [stop, position] of Object.entries(stops)) if (!Number.isInteger(position)) throw new Error(`the stop ${stop} is at ${position}; stops are whole pixels (take the baseline again)`);
  const { context, page } = await open(browser, url, viewport);
  try {
    const shots = {};
    for (const stop of STOPS) {
      await page.evaluate((target) => new Promise((resolve) => {
        const step = () => {
          const left = target - scrollY;
          scrollTo({ top: Math.abs(left) < 90 ? target : scrollY + Math.sign(left) * 90, behavior: "instant" });
          if (scrollY === target || scrollY + innerHeight >= document.documentElement.scrollHeight - 1) resolve();
          else requestAnimationFrame(step);
        };
        step();
      }), stops[stop]);
      await page.waitForLoadState("networkidle");
      shots[stop] = await stillFrame(page);
    }
    return shots;
  } finally {
    await context.close();
  }
}

/** A screenshot once two in a row are the same: entrances over, the film resting. Endless animations are held at their start. */
async function stillFrame(page) {
  let previous;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    await page.waitForTimeout(450);
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) {
        if (animation.effect?.getComputedTiming().iterations !== Infinity) continue;
        animation.pause();
        animation.currentTime = 0;
      }
    });
    const shot = await page.screenshot({ type: "png", caret: "hide" });
    if (previous?.equals(shot)) return shot;
    previous = shot;
  }
  return previous;
}
