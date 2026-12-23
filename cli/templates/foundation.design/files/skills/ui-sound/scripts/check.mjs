#!/usr/bin/env node
// construct-placeholder: temporary content, replace before release
// /sound check: opens your app in headless Chrome, clicks through it, and reports
// every sound and vibration each click causes.
//
//   node check.mjs http://localhost:3000            check and write .sound/report.md
//   node check.mjs http://localhost:3000 --dry      list what it would click, click nothing
//
// Options
//   --max <n>      most elements to click (default 60)
//   --all          also click elements that look destructive (delete, log out, buy, ...)
//   --wait <ms>    wait after each click (default 400)
//   --repeat <n>   clicks per moment in the repeat pass that checks take rotation (default 5, 0 = off)
//   --fill         fill empty required form fields with test values before submit
//   --fresh        reload the start page before every element
//   --out <dir>    report folder (default .sound in the current folder)
//   --reduced-motion  emulate prefers-reduced-motion: reduce (haptics should stop, sound stays)
//   --headful      show the browser window
//   CHROME_PATH=/path/to/chrome overrides browser discovery.
//
// Zero npm dependencies. Node 22+ (global WebSocket and fetch).
// Exit 0 clean, 1 findings of type b, c, e or f, 2 could not run.

import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, platform, homedir } from "node:os";
import { join, resolve } from "node:path";

// ---------------------------------------------------------------- options

const argv = process.argv.slice(2);
const opts = { url: null, max: 60, all: false, dry: false, wait: 400, repeat: 5, fill: false, fresh: false, out: ".sound", headful: false, reducedMotion: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const next = () => {
    const v = argv[++i];
    if (v === undefined) fail(`${a} needs a value`);
    return v;
  };
  if (a === "--max") opts.max = Number(next());
  else if (a === "--all") opts.all = true;
  else if (a === "--dry") opts.dry = true;
  else if (a === "--wait") opts.wait = Number(next());
  else if (a === "--repeat") opts.repeat = Number(next());
  else if (a === "--fill") opts.fill = true;
  else if (a === "--fresh") opts.fresh = true;
  else if (a === "--out") opts.out = next();
  else if (a === "--headful") opts.headful = true;
  else if (a === "--reduced-motion") opts.reducedMotion = true;
  else if (a === "-h" || a === "--help") {
    console.log("usage: node check.mjs <url> [--dry] [--max 60] [--all] [--wait 400] [--repeat 5] [--fill] [--fresh] [--reduced-motion] [--out .sound] [--headful]");
    process.exit(0);
  } else if (a.startsWith("--")) fail(`unknown option ${a}`);
  else opts.url = a;
}
if (!opts.url) fail("usage: node check.mjs <url> [--dry] [--max 60] [--all]");
if (!/^[a-z]+:\/\//i.test(opts.url)) opts.url = `http://${opts.url}`;
if (typeof WebSocket !== "function") fail(`Node ${process.versions.node} has no global WebSocket. Use Node 22 or newer.`);

function fail(msg) {
  console.error(`sound check: ${msg}`);
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- browser discovery

function findBrowser() {
  if (process.env.CHROME_PATH) {
    if (existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    fail(`CHROME_PATH does not exist: ${process.env.CHROME_PATH}`);
  }
  const os = platform();
  const list = [];
  if (os === "darwin") {
    const apps = [
      "Google Chrome.app/Contents/MacOS/Google Chrome",
      "Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
      "Chromium.app/Contents/MacOS/Chromium",
      "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "Brave Browser.app/Contents/MacOS/Brave Browser",
    ];
    for (const root of ["/Applications", join(homedir(), "Applications")]) for (const app of apps) list.push(join(root, app));
  } else if (os === "win32") {
    const roots = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);
    const exes = [
      "Google\\Chrome\\Application\\chrome.exe",
      "Microsoft\\Edge\\Application\\msedge.exe",
      "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
      "Chromium\\Application\\chrome.exe",
    ];
    for (const root of roots) for (const exe of exes) list.push(join(root, exe));
  } else {
    const names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser"];
    for (const name of names) {
      try {
        const p = execFileSync("which", [name], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
        if (p) list.push(p);
      } catch {
        /* not installed */
      }
    }
    list.push("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium", "/usr/bin/microsoft-edge", "/usr/bin/brave-browser");
  }
  const found = list.find((p) => existsSync(p));
  if (!found) fail("no Chrome, Edge, Brave or Chromium found. Install one, or set CHROME_PATH.");
  return found;
}

function launch(path) {
  const dir = mkdtempSync(join(tmpdir(), "sound-check-"));
  const args = [
    opts.headful ? null : "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${dir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--autoplay-policy=user-gesture-required",
    "--mute-audio",
    "--window-size=1280,900",
    "about:blank",
  ].filter(Boolean);
  const child = spawn(path, args, { stdio: ["ignore", "ignore", "pipe"] });
  const cleanup = () => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* gone */
    }
    for (let i = 0; i < 5; i++) {
      try {
        rmSync(dir, { recursive: true, force: true });
        break;
      } catch {
        /* Windows keeps files locked for a moment */
      }
    }
  };
  const ws = new Promise((resolveWs, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("browser did not start within 20 s")), 20000);
    child.stderr.on("data", (d) => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolveWs(m[1]);
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`browser exited (${code}) before DevTools started:\n${buf.slice(-800)}`));
    });
  });
  return { ws, cleanup };
}

// ---------------------------------------------------------------- CDP

class CDP {
  constructor() {
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Set();
  }
  connect(url) {
    return new Promise((res, rej) => {
      this.ws = new WebSocket(url);
      this.ws.onopen = () => res();
      this.ws.onerror = () => rej(new Error(`cannot connect to ${url}`));
      this.ws.onmessage = (ev) => this.onMessage(JSON.parse(typeof ev.data === "string" ? ev.data : Buffer.from(ev.data).toString()));
      this.ws.onclose = () => {
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error("browser connection closed"));
        }
        this.pending.clear();
      };
    });
  }
  send(method, params = {}, sessionId, timeout = 15000) {
    const id = ++this.id;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error(`${method} timed out`));
      }, timeout);
      this.pending.set(id, { resolve: res, reject: rej, timer, method });
      this.ws.send(JSON.stringify(msg));
    });
  }
  onMessage(m) {
    if (m.id !== undefined) {
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      clearTimeout(p.timer);
      if (m.error) p.reject(new Error(`${p.method}: ${m.error.message}`));
      else p.resolve(m.result);
      return;
    }
    for (const h of this.handlers) h(m);
  }
  on(fn) {
    this.handlers.add(fn);
    return () => this.handlers.delete(fn);
  }
  waitFor(method, sessionId, timeout) {
    return new Promise((res) => {
      const off = this.on((m) => {
        if (m.method === method && (!sessionId || m.sessionId === sessionId)) {
          off();
          clearTimeout(t);
          res(m.params);
        }
      });
      const t = setTimeout(() => {
        off();
        res(null);
      }, timeout);
    });
  }
  close() {
    try {
      this.ws.close();
    } catch {
      /* closed */
    }
  }
}

// ---------------------------------------------------------------- in-page code
// Runs before any page script, in every document. It records sounds, vibrations
// and trusted clicks, and holds the helpers the crawler calls.

const RECORDER = String.raw`(() => {
  if (window.__soundRec) return;
  const now = () => performance.now();
  const rec = { plays: [], raw: [], vib: [], haptics: [], clicks: [] };
  rec.take = () => {
    const out = { plays: rec.plays.slice(), raw: rec.raw.slice(), vib: rec.vib.slice(), haptics: rec.haptics.slice(), clicks: rec.clicks.slice(), href: location.href, now: now() };
    rec.plays.length = 0; rec.raw.length = 0; rec.vib.length = 0; rec.haptics.length = 0; rec.clicks.length = 0;
    return out;
  };
  Object.defineProperty(window, "__soundRec", { value: rec, enumerable: false });

  addEventListener("sound:play", (e) => {
    const d = (e && e.detail) || {};
    rec.plays.push({ moment: String(d.moment), take: d.take, t: typeof d.t === "number" ? d.t : now() });
  }, true);
  addEventListener("sound:haptic", (e) => {
    const d = (e && e.detail) || {};
    rec.haptics.push({ moment: String(d.moment), pattern: d.pattern, via: d.via, t: now() });
  }, true);
  for (const type of ["pointerdown", "click"]) {
    addEventListener(type, (e) => { if (e.isTrusted) rec.clicks.push({ type, t: now() }); }, true);
  }

  const ids = new WeakMap();
  let nextId = 1;
  const bufferId = (b) => { if (!b) return null; let id = ids.get(b); if (!id) { id = nextId++; ids.set(b, id); } return id; };
  const wrapStart = (proto, kind) => {
    if (!proto || typeof proto.start !== "function") return;
    const orig = proto.start;
    proto.start = function (...args) {
      try {
        if (!(this.context && typeof OfflineAudioContext !== "undefined" && this.context instanceof OfflineAudioContext)) {
          rec.raw.push({ kind, t: now(), buffer: kind === "buffer" ? bufferId(this.buffer) : null, state: this.context ? this.context.state : null });
        }
      } catch (_) {}
      return orig.apply(this, args);
    };
  };
  if (window.AudioBufferSourceNode && Object.prototype.hasOwnProperty.call(AudioBufferSourceNode.prototype, "start")) wrapStart(AudioBufferSourceNode.prototype, "buffer");
  if (window.AudioScheduledSourceNode) wrapStart(AudioScheduledSourceNode.prototype, "oscillator");
  if (window.HTMLMediaElement) {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      try { rec.raw.push({ kind: "media", t: now(), src: this.currentSrc || this.src || "" }); } catch (_) {}
      return play.apply(this, args);
    };
  }
  try {
    Object.defineProperty(Navigator.prototype, "vibrate", {
      configurable: true, writable: true,
      value: function (pattern) { rec.vib.push({ t: now(), pattern }); return true; },
    });
  } catch (_) {}

  // ---- helpers for the crawler
  const SEL = 'button, a[href], [role=button], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=option], input[type=checkbox], input[type=radio], input[type=submit], input[type=button], input[type=reset], input[type=image], select, summary';
  const DESTRUCTIVE = /delete|remove|log ?out|sign ?out|unsubscribe|pay now|buy|purchase|checkout/i;
  const PRIMARY_TEXT = /^(save|send|submit|pay|continue|confirm|done|post|add|create|sign up|get started|start|next|ok|apply|update|publish|share|join|book|reserve|order|upload|invite|accept)\b/i;
  const clean = (s) => String(s || "").replace(/\s+/g, " ").trim();
  const labelOf = (el) => {
    const a = el.getAttribute("aria-label") || "";
    if (clean(a)) return clean(a).slice(0, 60);
    const by = el.getAttribute("aria-labelledby");
    if (by) { const t = by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map((n) => n.textContent).join(" "); if (clean(t)) return clean(t).slice(0, 60); }
    if (el.tagName === "INPUT" && (el.type === "checkbox" || el.type === "radio") && el.labels && el.labels[0]) return clean(el.labels[0].textContent).slice(0, 60);
    if (el.tagName === "SELECT") {
      const l = el.labels && el.labels[0];
      const t = l ? Array.from(l.childNodes).filter((n) => n !== el && !(n.contains && n.contains(el))).map((n) => n.textContent).join(" ") : "";
      return clean(t || el.getAttribute("name") || "select").slice(0, 60);
    }
    const t = clean(el.innerText || el.textContent || "");
    if (t) return t.slice(0, 60);
    const v = el.value || el.title || el.getAttribute("name") || "";
    if (clean(v)) return clean(v).slice(0, 60);
    const img = el.querySelector && el.querySelector("img[alt], svg title");
    if (img) return clean(img.getAttribute("alt") || img.textContent).slice(0, 60);
    return "";
  };
  const cssPath = (el) => {
    const parts = [];
    let n = el;
    while (n && n.nodeType === 1 && n !== document.documentElement) {
      if (n.id && document.querySelectorAll("#" + CSS.escape(n.id)).length === 1) { parts.unshift("#" + CSS.escape(n.id)); break; }
      let i = 1, s = n;
      while ((s = s.previousElementSibling)) i++;
      parts.unshift(n.tagName.toLowerCase() + ":nth-child(" + i + ")");
      n = n.parentElement;
    }
    return parts.join(" > ");
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || cs.pointerEvents === "none") return false;
    if (el.closest('[aria-hidden="true"], [inert]')) return false;
    return true;
  };
  const kindOf = (el) => {
    const tag = el.tagName, role = el.getAttribute("role"), type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "A" && !role) {
      const href = el.getAttribute("href") || "";
      if (href === "#" || href === "" || /^javascript:/i.test(href)) return "button";
      if (href.startsWith("#")) return "anchor";
      return "link";
    }
    if (tag === "SELECT") return "select";
    if (["switch", "checkbox", "radio", "tab", "menuitemcheckbox", "option"].includes(role)) return "toggle";
    if (tag === "INPUT" && (type === "checkbox" || type === "radio")) return "toggle";
    if (tag === "INPUT" && (type === "submit" || type === "image")) return "submit";
    if (tag === "BUTTON" && (type === "submit" || (!type && el.form))) return "submit";
    return "button";
  };
  const isPrimary = (el, kind, label) => {
    if (kind === "submit") return true;
    if (kind !== "button") return false;
    const cls = (typeof el.className === "string" ? el.className : el.getAttribute("class") || "") + " " + (el.getAttribute("data-variant") || "");
    if (/(^|[\s-_:])(primary|cta)([\s-_]|$)|bg-primary|btn-primary/i.test(cls)) return true;
    return PRIMARY_TEXT.test(label);
  };
  const describe = (el) => {
    const kind = kindOf(el);
    const label = labelOf(el);
    const dialog = !!el.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal="true"]');
    return { path: cssPath(el), tag: el.tagName.toLowerCase(), role: el.getAttribute("role") || "", kind, label, dialog,
      primary: isPrimary(el, kind, label), destructive: DESTRUCTIVE.test(label + " " + (el.getAttribute("aria-label") || "") + " " + (el.value || "")),
      disabled: !!(el.disabled || el.getAttribute("aria-disabled") === "true"),
      href: el.tagName === "A" ? el.href : "" };
  };
  const clickTargetFor = (el) => {
    if (el.closest('[aria-hidden="true"], [inert]')) return null;
    if (visible(el)) return el;
    if (el.tagName === "INPUT" && el.labels) for (const l of el.labels) if (visible(l)) return l;
    return null;
  };
  const lib = {
    discover() {
      const out = [], seen = new Set();
      for (const el of document.querySelectorAll(SEL)) {
        if (el.closest("label") && el.tagName === "INPUT" && seen.has(el.closest("label"))) continue;
        const target = clickTargetFor(el);
        if (!target) continue;
        const d = describe(el);
        d.clickPath = target === el ? d.path : cssPath(target);
        if (seen.has(d.path)) continue;
        seen.add(d.path);
        out.push(d);
      }
      return out;
    },
    unmute() {
      // The checker must not stay muted after clicking the app's own mute control.
      try { if (localStorage.getItem("sound:muted") === "1") { localStorage.setItem("sound:muted", "0"); return true; } } catch (_) {}
      return false;
    },
    dialogOpen() {
      for (const el of document.querySelectorAll('dialog[open], [role=dialog], [role=alertdialog], [aria-modal="true"]')) if (visible(el)) return true;
      return false;
    },
    locate(path, clickPath, label) {
      let el = document.querySelector(path);
      if (!el || labelOf(el) !== label) {
        el = null;
        for (const c of document.querySelectorAll(SEL)) if (labelOf(c) === label && clickTargetFor(c)) { el = c; break; }
      }
      if (!el) return { missing: true };
      const target = (el === document.querySelector(path) && document.querySelector(clickPath)) || clickTargetFor(el);
      if (!target) return { missing: true };
      target.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const r = target.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      const hit = document.elementFromPoint(x, y);
      let covered = null;
      if (hit && !(hit === target || target.contains(hit) || (el.labels && Array.from(el.labels).some((l) => l === hit || l.contains(hit))))) {
        covered = describe(hit).tag + (labelOf(hit) ? ' "' + labelOf(hit) + '"' : "");
      }
      let invalidForm = false;
      const form = el.form || el.closest("form");
      if (form && kindOf(el) === "submit" && typeof form.checkValidity === "function") invalidForm = !form.checkValidity();
      return { x, y, covered, invalidForm, tag: el.tagName };
    },
    fill(path) {
      const el = document.querySelector(path);
      const form = el && (el.form || el.closest("form"));
      if (!form) return 0;
      let n = 0;
      for (const f of form.querySelectorAll("input, textarea, select")) {
        if (f.disabled || f.readOnly || f.type === "hidden" || f.type === "checkbox" || f.type === "radio" || f.type === "file") continue;
        if (f.value) continue;
        const v = f.type === "email" ? "test@example.com" : f.type === "number" ? "1" : f.type === "tel" ? "5550100" : f.type === "url" ? "https://example.com" : f.type === "date" ? "2026-01-01" : f.tagName === "SELECT" ? (f.options[1] || f.options[0] || {}).value : "Test";
        const proto = f.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : f.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
        setter.call(f, v);
        f.dispatchEvent(new Event("input", { bubbles: true }));
        f.dispatchEvent(new Event("change", { bubbles: true }));
        n++;
      }
      return n;
    },
    selectNext(path, label) {
      let el = document.querySelector(path);
      if (!el || el.tagName !== "SELECT") return null;
      const t = now();
      const i = el.options.length ? (el.selectedIndex + 1) % el.options.length : -1;
      if (i < 0) return null;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
      setter.call(el, el.options[i].value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return t;
    },
  };
  Object.defineProperty(window, "__soundLib", { value: lib, enumerable: false });
})();`;

// ---------------------------------------------------------------- page driver

const IMMEDIATE = new Set(["tap", "toggle", "open"]);
const AUDIO_URL = /\.(wav|mp3|ogg|m4a|aac|webm|flac)(\?|#|$)/i;

async function main() {
  const browserPath = findBrowser();
  const browser = launch(browserPath);
  let cdp;
  const stop = () => {
    if (cdp) cdp.close();
    browser.cleanup();
  };
  process.on("SIGINT", () => {
    stop();
    process.exit(130);
  });

  try {
    const wsUrl = await browser.ws;
    cdp = new CDP();
    await cdp.connect(wsUrl);
    const version = await cdp.send("Browser.getVersion");
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    const S = (method, params, timeout) => cdp.send(method, params, sessionId, timeout);

    const consoleWarnings = [];
    const pageErrors = [];
    const failedAudio = [];
    cdp.on((m) => {
      if (m.method === "Target.targetCreated" && m.params.targetInfo.type === "page" && m.params.targetInfo.targetId !== targetId) {
        cdp.send("Target.closeTarget", { targetId: m.params.targetInfo.targetId }).catch(() => {});
      }
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.consoleAPICalled") {
        const text = m.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
        if (/\[sound\]/.test(text)) consoleWarnings.push(text);
      } else if (m.method === "Runtime.exceptionThrown") {
        const d = m.params.exceptionDetails;
        pageErrors.push((d.exception && d.exception.description) || d.text);
      } else if (m.method === "Page.javascriptDialogOpening") {
        S("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
      } else if (m.method === "Network.responseReceived") {
        const r = m.params.response;
        if (r.status >= 400 && AUDIO_URL.test(r.url)) failedAudio.push(`${r.status} ${r.url}`);
      }
    });

    await cdp.send("Target.setDiscoverTargets", { discover: true });
    await S("Page.enable");
    await S("Runtime.enable");
    await S("Network.enable");
    await S("Page.addScriptToEvaluateOnNewDocument", { source: RECORDER });
    await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" }).catch(() => {});
    if (opts.reducedMotion) await S("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

    const evaluate = async (expression, timeout = 8000) => {
      const r = await S("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, timeout);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const call = (fn, ...args) => evaluate(`window.__soundLib.${fn}(${args.map((a) => JSON.stringify(a)).join(",")})`);
    const takeRec = async () => {
      try {
        return await evaluate("window.__soundRec ? window.__soundRec.take() : null");
      } catch {
        return null;
      }
    };

    let docSeq = 0;
    const navigate = async (url) => {
      const load = cdp.waitFor("Page.loadEventFired", sessionId, 20000);
      const r = await S("Page.navigate", { url }, 20000);
      if (r.errorText) throw new Error(`could not open ${url}: ${r.errorText}`);
      if (r.loaderId) await load;
      await sleep(700);
      docSeq++;
    };
    const mouseClick = async (x, y) => {
      await S("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await S("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await S("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
    };
    const escape = async () => {
      const key = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 };
      await S("Input.dispatchKeyEvent", { type: "keyDown", ...key });
      await S("Input.dispatchKeyEvent", { type: "keyUp", ...key });
    };
    const currentUrl = async () => {
      try {
        return await evaluate("location.href", 3000);
      } catch {
        return null;
      }
    };

    // ---- 1. load the page, watch it idle with no gesture
    const startUrl = opts.url;
    await navigate(startUrl);
    await sleep(800);
    const landed = (await currentUrl()) || startUrl;
    const loadRec = await takeRec();
    const loadSounds = loadRec ? mergeSounds(loadRec) : [];
    const loadVib = loadRec ? loadRec.vib : [];

    // ---- 2. discover
    const found = await call("discover");
    const links = [];
    const skipped = [];
    const queue = [];
    for (const d of found) {
      if (d.kind === "link") links.push(d);
      else if (d.disabled) skipped.push({ ...d, reason: "disabled" });
      else if (d.destructive && !opts.all) skipped.push({ ...d, reason: "looks destructive (use --all to click)" });
      else queue.push(d);
    }

    if (opts.dry) {
      console.log(`/sound check --dry  ${startUrl}\n`);
      console.log(`would click (${Math.min(queue.length, opts.max)} of ${queue.length}):`);
      queue.slice(0, opts.max).forEach((d, i) => console.log(`  ${String(i + 1).padStart(2)}. ${d.kind.padEnd(7)} ${name(d)}${d.primary ? "  [primary]" : ""}`));
      if (skipped.length) {
        console.log(`\nskipped (${skipped.length}):`);
        skipped.forEach((d) => console.log(`      ${name(d)}  (${d.reason})`));
      }
      if (links.length) {
        console.log(`\nnavigation links, not clicked (${links.length}):`);
        links.forEach((d) => console.log(`      ${name(d)} -> ${d.href}`));
      }
      console.log("\nDialogs opened by these elements are explored when the check runs for real.");
      return 0;
    }

    // ---- 3. click through
    const results = [];
    const knownPaths = new Set(found.map((d) => d.path));
    let needsReset = false;
    const takeSeq = new Map(); // moment -> { doc, take } for the "same take twice" check
    const repeats = [];

    const noteTakes = (sounds, el) => {
      for (const s of sounds) {
        const key = s.moment || `raw:${s.kind}`;
        const id = s.take ?? s.buffer ?? s.src ?? null;
        if (id === null || id === undefined) continue;
        const prev = takeSeq.get(key);
        if (prev && prev.doc === docSeq && prev.id === id) repeats.push({ moment: key, take: id, element: name(el), previous: prev.element });
        takeSeq.set(key, { doc: docSeq, id, element: name(el) });
      }
    };

    const clickOne = async (d) => {
      if (opts.fresh || needsReset || ((await currentUrl()) || "") !== landed) {
        await navigate(startUrl);
        needsReset = false;
        await takeRec();
      }
      if (d.opener) {
        const o = await call("locate", d.opener.path, d.opener.clickPath, d.opener.label).catch(() => ({ missing: true }));
        if (o.missing || o.covered) return { ...d, status: "could not reopen its dialog" };
        await mouseClick(o.x, o.y);
        await sleep(opts.wait);
      }
      let loc;
      try {
        loc = await call("locate", d.path, d.clickPath, d.label);
      } catch (e) {
        return { ...d, status: `error: ${e.message}` };
      }
      if (loc.missing) {
        needsReset = true;
        return { ...d, status: "not found again (page changed)" };
      }
      if (loc.covered) {
        needsReset = true;
        return { ...d, status: `covered by ${loc.covered}` };
      }
      await sleep(60);
      if (opts.fill && d.kind === "submit") await call("fill", d.path).catch(() => 0);
      const invalid = opts.fill ? false : loc.invalidForm;
      await takeRec(); // drop anything that happened before this click
      const docBefore = docSeq;
      await mouseClick(loc.x, loc.y);
      let changeAt = null;
      if (d.kind === "select") {
        await sleep(120);
        await escape();
        changeAt = await call("selectNext", d.path, d.label).catch(() => null);
      }
      await sleep(opts.wait);
      const rec = await takeRec();
      const url = await currentUrl();
      const navigated = !rec || url === null || url !== landed;
      const res = { ...d, status: "clicked", invalidForm: invalid, navigated, children: [] };
      if (rec) {
        const sounds = mergeSounds(rec);
        const clickT = changeAt ?? (rec.clicks.find((c) => c.type === "click") || rec.clicks[0] || {}).t;
        res.sounds = sounds.map((s) => ({ ...s, latency: clickT !== undefined ? Math.round((s.t - clickT) * 10) / 10 : null }));
        res.vibrations = rec.vib.map((v) => v.pattern);
        res.iosSwitch = rec.haptics.filter((h) => h.via === "ios-switch").length;
        noteTakes(sounds, d);
      } else {
        res.sounds = [];
        res.vibrations = [];
      }
      if (await call("unmute").catch(() => false)) {
        res.status = "clicked (it muted the kit; unmuted and reloaded)";
        res.mutedKit = true;
        needsReset = true;
      }
      if (navigated) {
        needsReset = true;
        return res;
      }
      // dialogs this click opened: queue their controls, one level deep
      if (!d.opener) {
        const now = await call("discover").catch(() => []);
        for (const n of now) {
          if (knownPaths.has(n.path) || !n.dialog || n.kind === "link") continue;
          knownPaths.add(n.path);
          const child = { ...n, opener: { path: d.path, clickPath: d.clickPath, label: d.label, name: name(d) } };
          if (n.disabled) skipped.push({ ...child, reason: "disabled" });
          else if (n.destructive && !opts.all) skipped.push({ ...child, reason: "looks destructive (use --all to click)" });
          else res.children.push(child);
        }
      }
      await escape();
      await sleep(150);
      await takeRec(); // the close of a dialog is not this element's sound
      if (docSeq !== docBefore || (await call("dialogOpen").catch(() => true))) needsReset = true;
      return res;
    };

    for (let i = 0; i < queue.length && results.length < opts.max; i++) {
      const d = queue[i];
      if (process.stdout.isTTY) process.stdout.write(`\r  clicking ${results.length + 1}/${Math.min(queue.length, opts.max)} ${name(d).slice(0, 50).padEnd(50)}`);
      const res = await clickOne(d);
      results.push(res);
      // explore a dialog right after the control that opened it
      if (res.children && res.children.length) queue.splice(i + 1, 0, ...res.children);
    }
    const overMax = Math.max(0, queue.length - results.length);
    if (process.stdout.isTTY) process.stdout.write("\r" + " ".repeat(80) + "\r");

    // ---- 4. repeat pass: does each moment rotate its takes?
    const repeatRuns = [];
    if (opts.repeat > 0) {
      const covered = new Set();
      const picks = [];
      for (const r of results) {
        if (r.opener || r.navigated || !r.sounds || r.sounds.length === 0) continue;
        const keys = r.sounds.map((s) => s.moment || `raw:${s.kind}`);
        if (new Set(keys).size !== keys.length) continue; // a double fire is reported already
        if (keys.every((k) => covered.has(k))) continue;
        keys.forEach((k) => covered.add(k));
        picks.push(r);
      }
      for (const r of picks) {
        await navigate(startUrl);
        await takeRec();
        const takes = {};
        for (let k = 0; k < opts.repeat; k++) {
          const loc = await call("locate", r.path, r.clickPath, r.label).catch(() => ({ missing: true }));
          if (loc.missing || loc.covered) break;
          await mouseClick(loc.x, loc.y);
          await sleep(opts.wait);
          const rec = await takeRec();
          if (!rec) break;
          const sounds = mergeSounds(rec);
          for (const s of sounds) (takes[s.moment || `raw:${s.kind}`] ||= []).push(s.take ?? s.buffer ?? s.src ?? "?");
          noteTakes(sounds, r);
          await escape();
          await sleep(120);
          await takeRec();
          if ((await currentUrl()) !== landed) break;
        }
        for (const [moment, list] of Object.entries(takes)) repeatRuns.push({ moment, element: name(r), takes: list });
      }
    }

    // ---- 5. findings
    const findings = { a: [], b: [], c: [], d: [], e: [], f: [] };
    for (const s of loadSounds) findings.c.push({ detail: `${soundName(s)} started ${Math.round(s.t)} ms after page start, before any click` });
    for (const v of loadVib) findings.c.push({ detail: `vibration ${JSON.stringify(v.pattern)} before any click` });
    for (const r of results) {
      if (!r.status.startsWith("clicked")) continue;
      const sounds = r.sounds || [];
      if (sounds.length === 0 && (r.primary || r.kind === "toggle") && !r.invalidForm) {
        findings.a.push({ element: name(r), detail: r.kind === "toggle" ? "toggle with no sound" : "primary button with no sound" });
      }
      const moments = new Map();
      for (const s of sounds) if (s.moment) moments.set(s.moment, (moments.get(s.moment) || 0) + 1);
      const stacked = sounds.some((s, i) => i > 0 && s.t - sounds[i - 1].t < 80);
      const sameTwice = [...moments.values()].some((n) => n > 1);
      if (stacked || sameTwice) findings.b.push({ element: name(r), detail: `${sounds.length} sounds from one click: ${sounds.map(soundName).join(", ")}` });
      const first = sounds[0];
      if (first && first.latency !== null) {
        const counts = first.moment ? IMMEDIATE.has(first.moment) : first.latency < 300;
        if (counts && first.latency > 50) findings.e.push({ element: name(r), detail: `${soundName(first)} started ${first.latency} ms after the click` });
      }
    }
    const repeatGroups = new Map();
    for (const rp of repeats) {
      const key = `${rp.moment}|${rp.take}|${rp.element}`;
      const g = repeatGroups.get(key) || { ...rp, times: 0 };
      g.times++;
      repeatGroups.set(key, g);
    }
    for (const g of repeatGroups.values()) {
      const what = g.moment.startsWith("raw:") ? `the same ${g.moment.slice(4)} (#${g.take})` : `${g.moment} take ${g.take}`;
      findings.d.push({ element: g.element, detail: `played ${what} twice in a row${g.times > 1 ? ` (${g.times} times)` : ""}${g.previous !== g.element ? `, right after ${g.previous}` : ""}` });
    }
    for (const w of consoleWarnings) findings.f.push({ detail: w });
    for (const u of [...new Set(failedAudio)]) findings.f.push({ detail: u });
    if (opts.reducedMotion) {
      for (const r of results) if ((r.vibrations || []).length) findings.a.push({ element: name(r), detail: `vibrated ${JSON.stringify(r.vibrations)} while reduced motion is on` });
    }

    // ---- 6. report
    const kitSeen = results.some((r) => (r.sounds || []).some((s) => s.source === "kit"));
    const report = {
      url: startUrl,
      date: new Date().toISOString(),
      browser: `${version.product} (${browserPath})`,
      kit: kitSeen,
      clicked: results.filter((r) => r.status.startsWith("clicked")).length,
      withSound: results.filter((r) => (r.sounds || []).length > 0).length,
      elements: results.map(publicResult),
      skipped: skipped.map((s) => ({ element: name(s), reason: s.reason })),
      notClicked: overMax,
      links: links.map((l) => ({ element: name(l), href: l.href })),
      repeatPass: repeatRuns,
      findings,
      pageErrors: [...new Set(pageErrors)].slice(0, 20),
    };
    const outDir = resolve(process.cwd(), opts.out);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "report.json"), JSON.stringify(report, null, 2));
    writeFileSync(join(outDir, "report.md"), toMarkdown(report));

    printSummary(report, join(opts.out, "report.md"));
    const failing = findings.b.length + findings.c.length + findings.e.length + findings.f.length;
    return failing > 0 ? 1 : 0;
  } finally {
    stop();
  }
}

// ---------------------------------------------------------------- helpers

function mergeSounds(rec) {
  // Kit events are the truth when present; raw starts within 5 ms of one are that same play.
  const kit = rec.plays.map((p) => ({ source: "kit", moment: p.moment, take: p.take, t: p.t }));
  const raw = rec.raw
    .filter((r) => !kit.some((k) => Math.abs(k.t - r.t) < 5))
    .map((r) => ({ source: r.kind, kind: r.kind, buffer: r.buffer ?? undefined, src: r.src || undefined, t: r.t }));
  return [...kit, ...raw].sort((a, b) => a.t - b.t);
}

function name(d) {
  const label = d.label ? ` "${d.label}"` : "";
  const what = d.role ? `${d.tag}[role=${d.role}]` : d.tag;
  const inside = d.opener ? ` (in dialog from "${d.opener.label}")` : "";
  return `${what}${label}${inside}`;
}

function soundName(s) {
  if (s.source === "kit") return `${s.moment} take ${s.take}`;
  if (s.kind === "media") return `<audio> ${String(s.src).split("/").pop()}`;
  if (s.kind === "buffer") return `buffer #${s.buffer}`;
  return s.kind;
}

function publicResult(r) {
  return {
    element: name(r),
    kind: r.kind,
    primary: r.primary,
    status: r.status,
    navigated: !!r.navigated,
    invalidForm: !!r.invalidForm,
    sounds: (r.sounds || []).map((s) => ({ sound: soundName(s), moment: s.moment ?? null, take: s.take ?? null, latencyMs: s.latency })),
    vibrations: r.vibrations || [],
  };
}

const TITLES = {
  a: "Primary buttons and toggles with no sound",
  b: "Double fire: 2+ sounds from one click",
  c: "Sound or vibration on load, before any gesture",
  d: "Same take twice in a row",
  e: "Latency over 50 ms (tap, toggle, open)",
  f: "Sound files failed to load",
};

function toMarkdown(r) {
  const lines = [];
  lines.push(`# /sound check`, "", `- URL: ${r.url}`, `- Date: ${r.date}`, `- Browser: ${r.browser}`, `- /sound kit seen: ${r.kit ? "yes" : "no (raw audio only)"}`, `- Clicked: ${r.clicked}, with sound: ${r.withSound}, skipped: ${r.skipped.length}, over --max: ${r.notClicked}, links not clicked: ${r.links.length}`, "");
  lines.push("## Findings", "");
  let any = false;
  for (const k of Object.keys(TITLES)) {
    const list = r.findings[k];
    if (!list.length) continue;
    any = true;
    lines.push(`### (${k}) ${TITLES[k]}${["b", "c", "e", "f"].includes(k) ? " (fails the check)" : ""}`, "");
    for (const f of list) lines.push(`- ${f.element ? `${f.element}: ` : ""}${f.detail}`);
    lines.push("");
  }
  if (!any) lines.push("None.", "");
  lines.push("## Every click", "", "| # | Element | Kind | Result | Sound | Latency | Vibration |", "|---|---|---|---|---|---|---|");
  r.elements.forEach((e, i) => {
    const s = e.sounds.map((x) => x.sound).join(", ") || "none";
    const l = e.sounds.map((x) => (x.latencyMs === null ? "?" : `${x.latencyMs} ms`)).join(", ") || "";
    const v = e.vibrations.map((x) => JSON.stringify(x)).join(", ") || "";
    const result = e.status + (e.navigated ? ", navigated" : "") + (e.invalidForm ? ", form invalid (not submitted)" : "");
    lines.push(`| ${i + 1} | ${esc(e.element)}${e.primary ? " (primary)" : ""} | ${e.kind} | ${esc(result)} | ${esc(s)} | ${l} | ${v} |`);
  });
  lines.push("");
  if (r.repeatPass.length) {
    lines.push("## Repeat pass (take rotation)", "");
    for (const p of r.repeatPass) lines.push(`- ${p.moment} via ${p.element}: takes ${p.takes.join(" ") || "none"}`);
    lines.push("");
  }
  if (r.skipped.length) {
    lines.push("## Skipped", "");
    for (const s of r.skipped) lines.push(`- ${s.element}: ${s.reason}`);
    lines.push("");
  }
  if (r.links.length) {
    lines.push("## Navigation links (not clicked; navigation should be silent)", "");
    for (const l of r.links) lines.push(`- ${l.element} -> ${l.href}`);
    lines.push("");
  }
  if (r.pageErrors.length) {
    lines.push("## Page errors seen", "");
    for (const e of r.pageErrors) lines.push("- " + String(e).split("\n")[0]);
    lines.push("");
  }
  return lines.join("\n");
}

function esc(s) {
  return String(s).replace(/\|/g, "\\|");
}

function printSummary(r, path) {
  console.log(`/sound check  ${r.url}`);
  console.log(`clicked ${r.clicked} · with sound ${r.withSound} · skipped ${r.skipped.length}${r.notClicked ? ` · over --max ${r.notClicked}` : ""} · links ${r.links.length} · kit ${r.kit ? "yes" : "no"}`);
  const keys = Object.keys(TITLES).filter((k) => r.findings[k].length);
  if (!keys.length) console.log("findings: none");
  else {
    console.log("findings:");
    for (const k of keys) {
      const list = r.findings[k];
      console.log(`  (${k}) ${TITLES[k]}: ${list.length}${["b", "c", "e", "f"].includes(k) ? "  FAIL" : ""}`);
      for (const f of list.slice(0, 5)) console.log(`      ${f.element ? `${f.element}: ` : ""}${f.detail}`);
      if (list.length > 5) console.log(`      … ${list.length - 5} more`);
    }
  }
  if (r.repeatPass.length) console.log(`repeat pass: ${r.repeatPass.map((p) => `${p.moment} ${p.takes.join("")}`).join(" · ")}`);
  console.log(`report: ${path}`);
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(`sound check: ${err && err.message ? err.message : err}`);
    process.exit(2);
  },
);
