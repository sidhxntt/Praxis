/**
 * JUNO · website hero, the framework-free core
 *
 * The first screen of a product designer's portfolio, made as a page of her
 * notebook: pale lined paper, a tiny pixel nav, "my name is" in handwriting,
 * and the name set in a chunky pixel face inside a design tool's selection
 * frame with its eight handles. Washi-tape labels point at it with drawn
 * arrows, three taped polaroids sit at the edges, three torn notes carry her
 * numbers, and a pixel smiley sticker waits in the corner.
 *
 * The page is a desk you can touch. Everything taped or framed can be picked
 * up: it tilts as it moves, casts a deeper shadow, and springs home when you
 * let go. The polaroids hang from their tape, so they swing like a pendulum
 * and settle. Drag a handle of the frame and the name stretches with it like
 * in a design tool (the size readout counts), then eases back. Point at a
 * tape label and it peels up from one end.
 *
 * Left alone, a hand you cannot see does it for you: a polaroid is pulled and
 * let go, the frame is stretched, the labels lift one after another, the
 * smiley winks. It stops for six seconds after any real touch.
 *
 * This file is the whole hero: its markup (render), its CSS, the desk, the
 * events and the cleanup (mount). The React, Vue, Astro and Angular
 * components beside it only render the markup and mount it. No framework, no
 * dependency. The typefaces are self-hosted (the CSS loads them from
 * /fonts/); the name itself is drawn from a small pixel alphabet in this file,
 * so it can stretch without blurring.
 *
 *   const hero = mount(element, { name: "MIRA", frame: "#2f6bff", paper: "grid" });
 *   hero.update({ cta: "See my work" });
 *   hero.destroy();
 *
 * Props
 *   name      the name in the frame (A–Z, 0–9)            "JUNO"
 *   line      the statement, two lines                    ["I make software you stop noticing", "because it just works."]
 *   cta       the button                                  "See the work"
 *   frame     the selection frame's colour                "#f0452e"
 *   paper     "lined" | "grid" | "plain"                  "lined"
 *   portrait  polaroid 1 (square)                         "/design/websites/juno/juno.webp"
 *   street    polaroid 2 (square)                         "/design/websites/juno/tram.webp"
 *   desk      polaroid 3 (square)                         "/design/websites/juno/desk.webp"
 *   sound     tiny synthesized paper sounds               false
 *   onCta     called when the button is pressed (the element also
 *             dispatches a bubbling "juno:cta" event)
 *
 * Fills its container's width; height is var(--design-h, 100svh), never under
 * 640px. Responsive by container query: on a phone the nav shortens, the
 * statement breaks into three lines and two polaroids overlap at the bottom.
 * Everything pauses off screen and in a hidden tab.
 * Reduced motion: nothing plays by itself, a dropped thing goes home without
 * a bounce, labels do not peel.
 * Keyboard: every piece is a Tab stop. Arrow keys nudge it (it springs home);
 * on the frame, arrow keys stretch the name instead.
 * Sound: off unless `sound` is set; then silent until the visitor interacts and
 * <html data-cd-mute="1">. The AudioContext is created on the first sound.
 */
export const DEFAULTS = {
    name: "JUNO",
    line: ["I make software you stop noticing", "because it just works."],
    cta: "See the work",
    frame: "#f0452e",
    paper: "lined",
    portrait: "/design/websites/juno/juno.webp",
    street: "/design/websites/juno/tram.webp",
    desk: "/design/websites/juno/desk.webp",
    sound: false,
};
function settings(props) {
    const out = { ...DEFAULTS };
    for (const key of Object.keys(props)) {
        const value = props[key];
        if (value !== undefined)
            out[key] = value;
    }
    return out;
}
function blipMaker(isOn) {
    let ctx = null;
    const play = (b) => {
        if (!isOn() || typeof window === "undefined")
            return;
        if (document.documentElement.dataset["cdMute"] === "1")
            return;
        const ua = navigator.userActivation;
        if (ua && !ua.hasBeenActive)
            return;
        try {
            const AC = window.AudioContext ?? window.webkitAudioContext;
            if (!AC)
                return;
            const a = (ctx ??= new AC());
            if (a.state === "suspended")
                void a.resume();
            const t = a.currentTime;
            const d = Math.min(b.d ?? 0.04, 0.06);
            const amp = a.createGain();
            amp.gain.setValueAtTime(0.0001, t);
            amp.gain.exponentialRampToValueAtTime(Math.min(b.g ?? 0.03, 0.06), t + 0.005);
            amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
            amp.connect(a.destination);
            if (b.noise) {
                const buf = a.createBuffer(1, Math.ceil(a.sampleRate * d), a.sampleRate);
                const ch = buf.getChannelData(0);
                for (let i = 0; i < ch.length; i++)
                    ch[i] = Math.random() * 2 - 1;
                const n = a.createBufferSource();
                n.buffer = buf;
                const bp = a.createBiquadFilter();
                bp.type = "bandpass";
                bp.frequency.setValueAtTime(b.f, t);
                if (b.to)
                    bp.frequency.exponentialRampToValueAtTime(b.to, t + d);
                bp.Q.value = b.q ?? 0.9;
                n.connect(bp).connect(amp);
                n.start(t);
                n.stop(t + d + 0.01);
            }
            else {
                const o = a.createOscillator();
                o.type = "triangle";
                o.frequency.setValueAtTime(b.f, t);
                if (b.to)
                    o.frequency.exponentialRampToValueAtTime(b.to, t + d);
                o.connect(amp);
                o.start(t);
                o.stop(t + d + 0.01);
            }
        }
        catch {
            /* no sound is fine */
        }
    };
    const close = () => void ctx?.close().catch(() => { });
    return { play, close };
}
/* ------------------------------------------------------------------ the pixel alphabet
   Nine rows a letter, strokes two cells thick. Drawn as SVG rects, so the
   word can be squashed and stretched and stays sharp. */
const GLYPHS = {
    A: [".####.", "######", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##"],
    B: ["#####.", "######", "##..##", "#####.", "######", "##..##", "##..##", "######", "#####."],
    C: [".#####", "######", "##....", "##....", "##....", "##....", "##....", "######", ".#####"],
    D: ["#####.", "######", "##..##", "##..##", "##..##", "##..##", "##..##", "######", "#####."],
    E: ["######", "######", "##....", "#####.", "#####.", "##....", "##....", "######", "######"],
    F: ["######", "######", "##....", "#####.", "#####.", "##....", "##....", "##....", "##...."],
    G: [".#####", "######", "##....", "##....", "##.###", "##.###", "##..##", "######", ".#####"],
    H: ["##..##", "##..##", "##..##", "######", "######", "##..##", "##..##", "##..##", "##..##"],
    I: ["######", "######", "..##..", "..##..", "..##..", "..##..", "..##..", "######", "######"],
    J: ["....##", "....##", "....##", "....##", "....##", "....##", "##..##", "######", ".####."],
    K: ["##..##", "##..##", "##.##.", "####..", "####..", "##.##.", "##..##", "##..##", "##..##"],
    L: ["##....", "##....", "##....", "##....", "##....", "##....", "##....", "######", "######"],
    M: ["##....##", "###..###", "########", "########", "##.##.##", "##.##.##", "##....##", "##....##", "##....##"],
    N: ["##...##", "###..##", "###..##", "####.##", "##.####", "##..###", "##..###", "##...##", "##...##"],
    O: [".####.", "######", "##..##", "##..##", "##..##", "##..##", "##..##", "######", ".####."],
    P: ["#####.", "######", "##..##", "##..##", "######", "#####.", "##....", "##....", "##...."],
    Q: [".####.", "######", "##..##", "##..##", "##..##", "##..##", "##.###", "######", ".#####"],
    R: ["#####.", "######", "##..##", "##..##", "#####.", "#####.", "##.##.", "##..##", "##..##"],
    S: [".#####", "######", "##....", "#####.", ".#####", "....##", "....##", "######", "#####."],
    T: ["######", "######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
    U: ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "##..##", "######", ".####."],
    V: ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####.", ".####.", "..##.."],
    W: ["##....##", "##....##", "##....##", "##.##.##", "##.##.##", "########", "########", "###..###", "##....##"],
    X: ["##..##", "##..##", "##..##", ".####.", "..##..", ".####.", "##..##", "##..##", "##..##"],
    Y: ["##..##", "##..##", "##..##", ".####.", "..##..", "..##..", "..##..", "..##..", "..##.."],
    Z: ["######", "######", "....##", "...##.", "..##..", ".##...", "##....", "######", "######"],
    "0": [".####.", "######", "##..##", "##.###", "###.##", "##..##", "##..##", "######", ".####."],
    "1": ["..##..", ".###..", "####..", "..##..", "..##..", "..##..", "..##..", "######", "######"],
    "2": [".####.", "######", "##..##", "....##", "...##.", "..##..", ".##...", "######", "######"],
    "3": ["#####.", "######", "....##", ".####.", ".####.", "....##", "....##", "######", "#####."],
    "4": ["##..##", "##..##", "##..##", "######", "######", "....##", "....##", "....##", "....##"],
    "5": ["######", "######", "##....", "#####.", "######", "....##", "....##", "######", "#####."],
    "6": [".#####", "######", "##....", "#####.", "######", "##..##", "##..##", "######", ".####."],
    "7": ["######", "######", "....##", "...##.", "..##..", "..##..", "..##..", "..##..", "..##.."],
    "8": [".####.", "######", "##..##", ".####.", ".####.", "##..##", "##..##", "######", ".####."],
    "9": [".####.", "######", "##..##", "##..##", "######", ".#####", "....##", "######", "#####."],
    "!": ["##", "##", "##", "##", "##", "##", "..", "##", "##"],
    "?": [".####.", "######", "##..##", "....##", "..###.", "..##..", "......", "..##..", "..##.."],
    ".": ["..", "..", "..", "..", "..", "..", "..", "##", "##"],
    "-": ["....", "....", "....", "####", "####", "....", "....", "....", "...."],
    " ": ["...", "...", "...", "...", "...", "...", "...", "...", "..."],
};
function pixelWord(word) {
    const runs = [];
    let x = 0;
    for (const ch of word.toUpperCase().slice(0, 14)) {
        const g = GLYPHS[ch] ?? GLYPHS["-"];
        const gw = g[0].length;
        for (let r = 0; r < 9; r++) {
            const row = g[r];
            let c = 0;
            while (c < gw) {
                if (row[c] === "#") {
                    let e = c;
                    while (e < gw && row[e] === "#")
                        e++;
                    runs.push({ x: x + c, y: r, w: e - c });
                    c = e;
                }
                else
                    c++;
            }
        }
        x += gw + 1;
    }
    return { w: Math.max(1, x - 1), runs };
}
/** The name's rects, as SVG markup. */
const wordRects = (runs) => runs.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="1.03"></rect>`).join("");
/* ------------------------------------------------------------------ the desk
   What lies on the page. Positions are in % of the page (desktop), the phone
   recomposes them in the CSS by key. */
const TAGS = [
    { k: "t1", text: "Makes things", tone: "#a9e5c5", hand: false },
    { k: "t2", text: "Sweats the details", tone: "#f6d667", hand: false },
    { k: "t3", text: "Product designer", tone: "#f6d667", hand: true },
    { k: "t4", text: "Lisbon, PT", tone: "#a9e5c5", hand: true },
];
const NOTES = [
    { k: "n1", big: "3.2×", small: "more trips planned", by: "Tramline", tone: "#b9cdf6" },
    { k: "n2", big: "−41%", small: "taps to split a bill", by: "Tally", tone: "#f6e3a1" },
    { k: "n3", big: "11", small: "apps shipped since 2019", by: "and counting", tone: "#b5e6c9" },
];
const TABS = ["Home", "About", "Work", "Playground"];
const SCRIPT = [
    { at: 0.7, dur: 1.0, hold: 0.25, k: "p2", to: [-0.1, 0.06] },
    { at: 3.1, dur: 0.85, hold: 0.3, handle: "se", to: [0.085, 0.032] },
    { at: 5.5, peel: true },
    { at: 7.5, wink: true },
    { at: 8.3, dur: 0.9, hold: 0.2, k: "p1", to: [0.075, -0.06] },
    { at: 10.3, dur: 0.8, hold: 0.2, k: "n2", to: [0.04, -0.05] },
    { at: 11.7, dur: 0.7, hold: 0.25, handle: "w", to: [-0.06, 0] },
];
const LOOP = 14;
const SIDES = ["l", "t", "r", "b"];
const HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const easeIO = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/* How to move things, read after each item's own name (its visible text). */
const HINT = "jno-hint";
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/**
 * The hero's markup, as HTML: what the server sends (Next.js, Astro) and what
 * mount writes into an empty element. Pure, so it runs on the server.
 */
export function render(props = {}) {
    const s = settings(props);
    const word = pixelWord(s.name);
    const tag = (t) => `<div class="jno-tag" data-drag="${t.k}" data-tag="true" data-k="${t.k}" data-hand="${t.hand}" style="--c:${t.tone}" tabindex="0" role="button" aria-describedby="${HINT}-tag">`
        + `<span class="jno-tag-sh" aria-hidden="true"></span>`
        + `<span class="jno-tag-half jno-tag-flat"><span class="jno-tag-txt">${escapeHtml(t.text)}</span></span>`
        + `<span class="jno-tag-half jno-tag-flap" aria-hidden="true"><span class="jno-tag-txt">${escapeHtml(t.text)}</span></span>`
        + `</div>`;
    const polaroid = (k, src, cap, tape) => `<div class="jno-pol" data-drag="${k}" data-hang="1" data-k="${k}" tabindex="0" role="button" aria-label="${escapeHtml(`Photograph: ${cap}. Arrow keys nudge it; it swings back.`)}">`
        + `<span class="jno-tape" style="--c:${tape}" aria-hidden="true"></span>`
        + `<span class="jno-pol-pic"><img src="${escapeHtml(src)}" alt="" draggable="false"/></span>`
        + `<span class="jno-pol-cap">${escapeHtml(cap)}</span>`
        + `</div>`;
    return `<div class="jno-root" data-paper="${escapeHtml(s.paper)}" style="--jno-frame:${escapeHtml(s.frame)}">`
        + `<style>${css}</style>`
        + `<span id="${HINT}-tag" hidden="">A label you can move with the arrow keys; it springs back.</span>`
        + `<span id="${HINT}-frame" hidden="">In a selection frame. Arrow keys stretch the name; it eases back.</span>`
        + `<span id="${HINT}-note" hidden="">A note you can move with the arrow keys.</span>`
        + `<span class="jno-paper" aria-hidden="true"></span>`
        + `<span class="jno-margin" aria-hidden="true"></span>`
        + `<nav class="jno-nav" aria-label="Juno">`
        + `<span class="jno-dot" aria-hidden="true"><i></i></span>`
        + `<ul class="jno-tabs">`
        + TABS.map((t, i) => `<li data-on="${i === 0}" data-i="${i}"><span class="jno-ico" data-i="${i}" aria-hidden="true"></span>${t}</li>`).join("")
        + `</ul>`
        + `<span class="jno-nav-r">`
        + `<i class="jno-round" data-c="y" aria-hidden="true"></i>`
        + `<i class="jno-round" data-c="p" aria-hidden="true"></i>`
        + `<i class="jno-round" data-c="g" aria-hidden="true"></i>`
        + `<span class="jno-contact"><i aria-hidden="true"></i> Contact</span>`
        + `</span>`
        + `</nav>`
        + `<p class="jno-hello">my name is<svg viewBox="0 0 80 10" aria-hidden="true"><path d="M3 5.5c16-4 38-4.6 74-1.2"></path></svg></p>`
        + TAGS.map(tag).join("")
        + `<svg class="jno-arrow" data-k="a1" viewBox="0 0 60 40" aria-hidden="true"><path d="M4 5c18 1 34 9 47 27"></path><path d="M41 28l10 5 1-12"></path></svg>`
        + `<svg class="jno-arrow" data-k="a2" viewBox="0 0 60 40" aria-hidden="true"><path d="M56 6C38 7 22 15 9 31"></path><path d="M19 28L8 32 8 20"></path></svg>`
        + `<svg class="jno-arrow" data-k="a3" viewBox="0 0 60 40" aria-hidden="true"><path d="M5 34c14-2 30-9 46-26"></path><path d="M40 9l12-2-3 12"></path></svg>`
        + `<div class="jno-frame" data-drag="frame" tabindex="0" role="button" aria-describedby="${HINT}-frame">`
        + `<h1 class="jno-name" aria-label="${escapeHtml(s.name)}">`
        + `<svg viewBox="0 0 ${word.w} 9" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">${wordRects(word.runs)}</svg>`
        + `</h1>`
        + Object.keys(HANDLES).map((h) => `<i class="jno-h" data-handle="${h}" aria-hidden="true"></i>`).join("")
        + `<span class="jno-size" aria-hidden="true"><span>389 × 150</span></span>`
        + `</div>`
        + `<p class="jno-open"><i aria-hidden="true"></i> Open to new work from January</p>`
        + `<p class="jno-line">`
        + `<span>${escapeHtml(s.line[0])} <i class="jno-st jno-st-ring" aria-hidden="true"></i></span>`
        + `<span>${escapeHtml(s.line[1])} `
        + `<svg class="jno-st jno-st-flower" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true"><path d="M2 0h3v2h2v3h-2v2h-3v-2h-2v-3h2z" fill="#ff7eb0"></path><rect x="3" y="3" width="1" height="1" fill="#17181a"></rect></svg>`
        + `</span>`
        + `</p>`
        + `<button type="button" class="jno-cta"><i aria-hidden="true"><svg viewBox="0 0 7 7" shape-rendering="crispEdges"><path d="M3 1h1v1h1v1h1v1h-1v1h-1v1h-1v-2h-2v-1h2z" fill="#fff"></path></svg></i>${escapeHtml(s.cta)}</button>`
        + polaroid("p1", s.portrait, "that's me", "rgba(157,184,242,.78)")
        + polaroid("p2", s.street, "Tramline, 2026", "rgba(246,214,103,.8)")
        + polaroid("p3", s.desk, "desk, most days", "rgba(255,126,176,.7)")
        + NOTES.map((n) => `<div class="jno-note" data-drag="${n.k}" data-k="${n.k}" style="--c:${n.tone}" tabindex="0" role="button" aria-describedby="${HINT}-note"><b>${n.big}</b> <span>${n.small}</span> <em>${n.by}</em></div>`).join("")
        + `<div class="jno-smile" data-drag="smile" data-smile="true" tabindex="0" role="button" aria-label="A smiley sticker. Arrow keys move it; it springs back.">`
        + `<svg viewBox="0 0 40 40" aria-hidden="true">`
        + `<path class="jno-smile-bg" d="M20 1.5l3.6 3.1 4.6-1.1 1.9 4.3 4.6.9-.3 4.7 3.9 2.6-2.3 4.1 2.3 4.1-3.9 2.6.3 4.7-4.6.9-1.9 4.3-4.6-1.1L20 38.500l-3.6-3.100-4.6 1.100-1.900-4.300-4.600-.900.300-4.700-3.900-2.600 2.300-4.100-2.300-4.100 3.900-2.600-.300-4.700 4.600-.900 1.900-4.300 4.600 1.100z"></path>`
        + `<g shape-rendering="crispEdges">`
        + `<rect class="jno-eye" x="13" y="13" width="3" height="6"></rect>`
        + `<rect class="jno-eye jno-eye-r" x="24" y="13" width="3" height="6"></rect>`
        + `<path d="M11 22h3v3h3v3h6v-3h3v-3h3v3h-3v3h-3v3h-6v-3h-3v-3h-3z"></path>`
        + `</g>`
        + `</svg>`
        + `</div>`
        + `<p class="jno-hint" aria-hidden="true">pick anything up<svg viewBox="0 0 50 30"><path d="M3 8c14 12 26 14 42 7"></path><path d="M36 9l10 6-9 7"></path></svg></p>`
        + `</div>`;
}
/** Sets the text that follows an element's last child element (a label after an icon). */
function setTrailingText(node, text) {
    const last = node.lastChild;
    if (last && last.nodeType === 3)
        last.textContent = text;
    else
        node.appendChild(node.ownerDocument.createTextNode(text));
}
/**
 * Brings the hero to life inside `host`: on the markup render wrote there (by
 * the server or a framework), or, when `host` is empty, on markup it writes.
 */
export function mount(host, props = {}) {
    let s = settings(props);
    const created = !host.querySelector(".jno-root");
    if (created)
        host.innerHTML = render(s);
    const el = host.querySelector(".jno-root");
    const fr = el.querySelector(".jno-frame");
    const nameEl = el.querySelector(".jno-name");
    const nameSvg = nameEl.querySelector("svg");
    const readout = el.querySelector(".jno-size > span");
    const lines = el.querySelectorAll(".jno-line > span");
    const cta = el.querySelector(".jno-cta");
    const pics = el.querySelectorAll(".jno-pol-pic img");
    const sound = blipMaker(() => s.sound);
    const blip = sound.play;
    // Test DOMs (jsdom) have no matchMedia or requestAnimationFrame: they stay still.
    const hasRaf = typeof requestAnimationFrame === "function";
    const calm = !hasRaf || typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // the desk's state: nothing re-renders while things move
    const E = {
        items: new Map(),
        sides: { l: { v: 0, vel: 0, t: 0 }, t: { v: 0, vel: 0, t: 0 }, r: { v: 0, vel: 0, t: 0 }, b: { v: 0, vel: 0, t: 0 } },
        handle: null,
        grab: null,
        scale: 1,
        lastTouch: -1e9,
        t0: 0,
        fired: {},
    };
    el.querySelectorAll("[data-drag]").forEach((n) => {
        E.items.set(n.dataset["drag"] ?? "", { el: n, hang: n.dataset["hang"] === "1", x: 0, y: 0, vx: 0, vy: 0, th: 0, om: 0, held: 0, tx: 0, ty: 0, rest: true });
    });
    const tags = Array.from(el.querySelectorAll("[data-tag]"));
    const smile = el.querySelector("[data-smile]");
    const timers = [];
    let raf = 0;
    let last = 0;
    let seen = true;
    let running = false;
    const showSize = () => {
        const k = (el.offsetWidth > 700 ? 1440 : 390) / Math.max(1, el.offsetWidth);
        readout.textContent = `${Math.round(fr.offsetWidth * k)} × ${Math.round(fr.offsetHeight * k)}`;
    };
    showSize();
    const frameLimits = () => ({ w: fr.offsetWidth - E.sides.l.v - E.sides.r.v, h: fr.offsetHeight - E.sides.t.v - E.sides.b.v });
    const tick = (now) => {
        raf = 0;
        const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
        last = now;
        const W = el.offsetWidth;
        let busy = false;
        // the unseen hand
        const idle = !calm && now - E.lastTouch > 6000;
        if (idle) {
            if (!E.t0)
                E.t0 = now;
            const el_t = (now - E.t0) / 1000;
            const cycle = Math.floor(el_t / LOOP);
            const tt = el_t - cycle * LOOP;
            SCRIPT.forEach((s, i) => {
                if ("peel" in s) {
                    if (tt >= s.at && E.fired[i] !== cycle) {
                        E.fired[i] = cycle;
                        tags.forEach((tg, j) => {
                            timers.push(window.setTimeout(() => (tg.dataset["peel"] = "1"), j * 230));
                            timers.push(window.setTimeout(() => delete tg.dataset["peel"], j * 230 + 820));
                        });
                    }
                    return;
                }
                if ("wink" in s) {
                    if (tt >= s.at && E.fired[i] !== cycle && smile) {
                        E.fired[i] = cycle;
                        smile.dataset["wink"] = "1";
                        timers.push(window.setTimeout(() => delete smile.dataset["wink"], 640));
                    }
                    return;
                }
                const inMove = tt >= s.at && tt < s.at + s.dur + s.hold;
                const p = easeIO(clamp((tt - s.at) / s.dur, 0, 1));
                if ("k" in s) {
                    const it = E.items.get(s.k);
                    if (!it || it.held === 1)
                        return;
                    if (inMove) {
                        it.held = 2;
                        it.tx = s.to[0] * W * p;
                        it.ty = s.to[1] * W * p;
                        it.el.dataset["held"] = "1";
                    }
                    else if (it.held === 2) {
                        it.held = 0;
                        delete it.el.dataset["held"];
                    }
                }
                else {
                    if (E.handle && !E.handle.auto)
                        return;
                    const [hx, hy] = HANDLES[s.handle];
                    if (inMove) {
                        E.handle = { dir: s.handle, auto: true };
                        fr.dataset["pull"] = s.handle;
                        if (hx > 0)
                            E.sides.r.t = s.to[0] * W * p;
                        if (hx < 0)
                            E.sides.l.t = -s.to[0] * W * p;
                        if (hy > 0)
                            E.sides.b.t = s.to[1] * W * p;
                        if (hy < 0)
                            E.sides.t.t = -s.to[1] * W * p;
                    }
                    else if (E.handle?.auto && E.handle.dir === s.handle) {
                        E.handle = null;
                        delete fr.dataset["pull"];
                    }
                }
            });
            busy = true;
        }
        else {
            E.t0 = 0;
            E.fired = {};
        }
        // things on the desk
        E.items.forEach((it) => {
            const pvx = it.vx;
            if (it.held) {
                const nx = it.x + (it.tx - it.x) * Math.min(1, dt * 26);
                const ny = it.y + (it.ty - it.y) * Math.min(1, dt * 26);
                it.vx = (nx - it.x) / dt;
                it.vy = (ny - it.y) / dt;
                it.x = nx;
                it.y = ny;
            }
            else if (calm) {
                it.x = it.y = it.vx = it.vy = it.th = it.om = 0;
            }
            else {
                it.vx += (-96 * it.x - 11.5 * it.vx) * dt;
                it.vy += (-96 * it.y - 11.5 * it.vy) * dt;
                it.x += it.vx * dt;
                it.y += it.vy * dt;
            }
            if (!calm) {
                if (it.hang) {
                    // a pendulum under its tape: the hinge's acceleration swings it
                    const ax = clamp((it.vx - pvx) / dt, -9000, 9000);
                    it.om += (-46 * it.th - 4.2 * it.om + ax * 0.0042) * dt; // pulled right, the bottom lags left: a clockwise turn
                    it.th = clamp(it.th + it.om * dt, -0.6, 0.6);
                }
                else {
                    const want = clamp(it.vx * 0.00022, -0.16, 0.16);
                    it.th += (want - it.th) * Math.min(1, dt * 12);
                }
            }
            const still = !it.held && Math.abs(it.x) < 0.05 && Math.abs(it.y) < 0.05 && Math.abs(it.vx) < 1 && Math.abs(it.vy) < 1 && Math.abs(it.th) < 0.0006 && Math.abs(it.om) < 0.004;
            if (still) {
                if (!it.rest) {
                    it.rest = true;
                    it.x = it.y = it.th = 0;
                    it.el.style.transform = "";
                }
            }
            else {
                it.rest = false;
                busy = true;
                it.el.style.transform = `translate3d(${it.x.toFixed(2)}px, ${it.y.toFixed(2)}px, 0) rotate(calc(var(--r, 0deg) + ${(it.th * 57.3).toFixed(2)}deg))`;
            }
        });
        // the frame's four sides
        const lim = frameLimits();
        let moved = false;
        SIDES.forEach((sd) => {
            const side = E.sides[sd];
            const span = sd === "l" || sd === "r" ? lim.w : lim.h;
            const dir = E.handle ? HANDLES[E.handle.dir] : null;
            const pulled = dir && ((sd === "r" && dir[0] > 0) || (sd === "l" && dir[0] < 0) || (sd === "b" && dir[1] > 0) || (sd === "t" && dir[1] < 0));
            if (pulled) {
                const tgt = clamp(side.t, -span * 0.32, span * (sd === "l" || sd === "r" ? 0.5 : 0.7));
                const nv = side.v + (tgt - side.v) * Math.min(1, dt * 24);
                side.vel = (nv - side.v) / dt;
                side.v = nv;
            }
            else if (calm) {
                side.v = side.vel = 0;
            }
            else {
                side.vel += (-210 * side.v - 13 * side.vel) * dt;
                side.v += side.vel * dt;
                if (Math.abs(side.v) < 0.05 && Math.abs(side.vel) < 1)
                    side.v = side.vel = 0;
            }
            if (side.v !== 0 || side.vel !== 0 || pulled)
                moved = true;
            fr.style.setProperty(`--j${sd}`, `${side.v.toFixed(2)}px`);
        });
        if (moved) {
            busy = true;
            showSize();
        }
        if (busy && seen && !document.hidden)
            raf = requestAnimationFrame(tick);
        else {
            running = false;
            last = 0;
        }
    };
    const wake = () => {
        if (!hasRaf || running || !seen || document.hidden)
            return;
        running = true;
        raf = requestAnimationFrame(tick);
    };
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([e]) => {
        seen = e?.isIntersecting ?? true;
        if (seen)
            wake();
    });
    io?.observe(el);
    const onVis = () => wake();
    document.addEventListener("visibilitychange", onVis);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(showSize);
    ro?.observe(el);
    // the idle hand needs the loop to come back after a touch: check now and then
    const beat = window.setInterval(wake, 1000);
    /* ---------------------------------------------------------------- the pointer */
    const releaseAuto = () => {
        E.items.forEach((it) => {
            if (it.held === 2) {
                it.held = 0;
                delete it.el.dataset["held"];
            }
        });
        if (E.handle?.auto) {
            E.handle = null;
            delete fr.dataset["pull"];
        }
    };
    const onDown = (e) => {
        if (E.grab)
            return;
        const target = e.target;
        const hEl = target.closest("[data-handle]");
        const dEl = target.closest("[data-drag]");
        E.lastTouch = performance.now();
        if (!hEl && !dEl)
            return;
        releaseAuto();
        E.scale = el.getBoundingClientRect().width / Math.max(1, el.offsetWidth) || 1;
        const base = { l: E.sides.l.v, t: E.sides.t.v, r: E.sides.r.v, b: E.sides.b.v };
        if (hEl) {
            const dir = hEl.dataset["handle"] ?? "e";
            E.grab = { id: e.pointerId, key: null, handle: dir, sx: e.clientX, sy: e.clientY, ox: 0, oy: 0, base };
            E.handle = { dir, auto: false };
            SIDES.forEach((sd) => (E.sides[sd].t = E.sides[sd].v));
            fr.dataset["pull"] = dir;
        }
        else if (dEl) {
            const key = dEl.dataset["drag"] ?? "";
            const it = E.items.get(key);
            if (!it)
                return;
            E.grab = { id: e.pointerId, key, handle: null, sx: e.clientX, sy: e.clientY, ox: it.x, oy: it.y, base };
            it.held = 1;
            it.tx = it.x;
            it.ty = it.y;
            it.el.dataset["held"] = "1";
        }
        try {
            (hEl ?? dEl)?.setPointerCapture(e.pointerId);
        }
        catch {
            /* fine */
        }
        blip({ f: 2400, to: 900, d: 0.03, g: 0.02, noise: true });
        wake();
    };
    const onMove = (e) => {
        const g = E.grab;
        if (!g || g.id !== e.pointerId)
            return;
        E.lastTouch = performance.now();
        const dx = (e.clientX - g.sx) / E.scale;
        const dy = (e.clientY - g.sy) / E.scale;
        if (g.handle) {
            const [hx, hy] = HANDLES[g.handle];
            if (hx > 0)
                E.sides.r.t = g.base.r + dx;
            if (hx < 0)
                E.sides.l.t = g.base.l - dx;
            if (hy > 0)
                E.sides.b.t = g.base.b + dy;
            if (hy < 0)
                E.sides.t.t = g.base.t - dy;
        }
        else if (g.key) {
            const it = E.items.get(g.key);
            if (it) {
                it.tx = g.ox + dx;
                it.ty = g.oy + dy;
            }
        }
        wake();
    };
    const onUp = (e) => {
        const g = E.grab;
        if (!g || g.id !== e.pointerId)
            return;
        E.grab = null;
        E.lastTouch = performance.now();
        if (g.handle) {
            E.handle = null;
            delete fr.dataset["pull"];
            blip({ f: 520, to: 300, d: 0.05, g: 0.03 });
        }
        else if (g.key) {
            const it = E.items.get(g.key);
            if (it) {
                it.held = 0;
                delete it.el.dataset["held"];
            }
            blip({ f: 1500, to: 500, d: 0.04, g: 0.024, noise: true });
        }
        wake();
    };
    const onKey = (e) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
        const v = d[e.key];
        if (!v)
            return;
        const target = e.target;
        const dEl = target.closest("[data-drag]");
        if (!dEl)
            return;
        e.preventDefault();
        E.lastTouch = performance.now();
        releaseAuto();
        if (dEl.dataset["drag"] === "frame") {
            // on the frame the arrows stretch the name: a push on a side, which then eases back
            if (v[0] > 0)
                E.sides.r.vel += 900;
            if (v[0] < 0)
                E.sides.r.vel -= 700;
            if (v[1] > 0)
                E.sides.b.vel += 700;
            if (v[1] < 0)
                E.sides.b.vel -= 500;
            blip({ f: 520, to: 300, d: 0.05, g: 0.03 });
        }
        else {
            const it = E.items.get(dEl.dataset["drag"] ?? "");
            if (it) {
                it.vx += v[0] * 700;
                it.vy += v[1] * 700;
            }
            blip({ f: 1500, to: 500, d: 0.04, g: 0.024, noise: true });
        }
        wake();
    };
    const onCta = () => {
        s.onCta?.();
        host.dispatchEvent(new CustomEvent("juno:cta", { bubbles: true }));
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("keydown", onKey);
    cta.addEventListener("click", onCta);
    wake();
    return {
        update(next) {
            const previous = s;
            s = settings(next);
            if (s.name !== previous.name) {
                const word = pixelWord(s.name);
                nameEl.setAttribute("aria-label", s.name);
                nameSvg.setAttribute("viewBox", `0 0 ${word.w} 9`);
                nameSvg.innerHTML = wordRects(word.runs);
                showSize();
            }
            if (s.line[0] !== previous.line[0] && lines[0]?.firstChild)
                lines[0].firstChild.textContent = `${s.line[0]} `;
            if (s.line[1] !== previous.line[1] && lines[1]?.firstChild)
                lines[1].firstChild.textContent = `${s.line[1]} `;
            if (s.cta !== previous.cta)
                setTrailingText(cta, s.cta);
            if (s.frame !== previous.frame)
                el.style.setProperty("--jno-frame", s.frame);
            if (s.paper !== previous.paper)
                el.setAttribute("data-paper", s.paper);
            if (s.portrait !== previous.portrait)
                pics[0]?.setAttribute("src", s.portrait);
            if (s.street !== previous.street)
                pics[1]?.setAttribute("src", s.street);
            if (s.desk !== previous.desk)
                pics[2]?.setAttribute("src", s.desk);
        },
        destroy() {
            if (hasRaf && raf)
                cancelAnimationFrame(raf);
            raf = 0;
            running = false;
            io?.disconnect();
            ro?.disconnect();
            document.removeEventListener("visibilitychange", onVis);
            window.clearInterval(beat);
            timers.forEach((t) => window.clearTimeout(t));
            el.removeEventListener("pointerdown", onDown);
            el.removeEventListener("pointermove", onMove);
            el.removeEventListener("pointerup", onUp);
            el.removeEventListener("pointercancel", onUp);
            el.removeEventListener("keydown", onKey);
            cta.removeEventListener("click", onCta);
            sound.close();
            // leave the markup as render wrote it
            E.items.forEach((it) => {
                it.el.style.transform = "";
                delete it.el.dataset["held"];
            });
            tags.forEach((tg) => delete tg.dataset["peel"]);
            if (smile)
                delete smile.dataset["wink"];
            delete fr.dataset["pull"];
            for (const sd of SIDES)
                fr.style.removeProperty(`--j${sd}`);
            if (created)
                host.replaceChildren();
        },
    };
}
const TORN_L = "0em 0%, .26em 9%, .04em 21%, .3em 34%, .08em 47%, .28em 60%, .02em 73%, .27em 86%, .06em 100%";
const TORN_R = "calc(100% - .05em) 100%, calc(100% - .28em) 88%, calc(100% - .03em) 75%, calc(100% - .3em) 62%, calc(100% - .07em) 49%, calc(100% - .27em) 36%, calc(100% - .02em) 23%, calc(100% - .26em) 10%, calc(100% - .06em) 0%";
const css = `
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-wght-normal.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Inter Tight";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/inter-tight/inter-tight-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"Silkscreen";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/silkscreen/silkscreen-latin-400-normal.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Silkscreen";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/silkscreen/silkscreen-latin-ext-400-normal.woff2") format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"Silkscreen";font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/silkscreen/silkscreen-latin-700-normal.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Silkscreen";font-style:normal;font-weight:700;font-display:swap;src:url("/fonts/silkscreen/silkscreen-latin-ext-700-normal.woff2") format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"Reenie Beanie";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/reenie-beanie/reenie-beanie-latin-400-normal.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}

.jno-root {
  --jno-ink: #17181a;
  --jno-paper: #f1f2ee;
  --jno-rule: rgba(64, 92, 140, .13);
  --jno-pixel: "Silkscreen", ui-monospace, "SF Mono", Menlo, monospace;
  --jno-hand: "Reenie Beanie", "Bradley Hand", "Segoe Print", cursive;
  --jno-sans: "Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif;
  --jno-spring: cubic-bezier(.3, 1.5, .5, 1);
  container-type: inline-size;
  position: relative; isolation: isolate; overflow: hidden;
  width: 100%; height: var(--design-h, 100svh); min-height: 640px;
  background-color: var(--jno-paper);
  color: var(--jno-ink);
  font-family: var(--jno-sans);
  -webkit-font-smoothing: antialiased;
  user-select: none; -webkit-user-select: none;
}
/* the ruled paper is a child, so its container units measure the page */
.jno-paper { position: absolute; inset: 0; pointer-events: none; background-image: linear-gradient(to bottom, transparent calc(100% - 1px), var(--jno-rule) calc(100% - 1px)); background-size: 100% 1.9cqi; background-position: 0 .5cqi; }
.jno-root[data-paper="grid"] .jno-paper {
  background-image: linear-gradient(to bottom, transparent calc(100% - 1px), var(--jno-rule) calc(100% - 1px)), linear-gradient(to right, transparent calc(100% - 1px), var(--jno-rule) calc(100% - 1px));
  background-size: 1.9cqi 1.9cqi;
}
.jno-root[data-paper="plain"] .jno-paper { background-image: none; }
.jno-root *, .jno-root *::before, .jno-root *::after { box-sizing: border-box; }
.jno-margin { position: absolute; left: 5.2cqi; top: 0; bottom: 0; width: 1px; background: rgba(240, 69, 46, .16); pointer-events: none; }

/* ---------- nav */
.jno-nav { position: absolute; z-index: 30; left: 2.2cqi; right: 2.2cqi; top: 1.5cqi; height: 2.7cqi; display: flex; align-items: stretch; background: #fff; border: 1px solid rgba(23, 24, 26, .16); font-family: var(--jno-pixel); font-size: .72cqi; letter-spacing: .04em; text-transform: uppercase; }
.jno-dot { width: 2.7cqi; display: grid; place-items: center; border-right: 1px solid rgba(23, 24, 26, .1); }
.jno-dot i { width: 1.15cqi; height: 1.15cqi; border-radius: 50%; background: #ff7eb0; box-shadow: inset 0 0 0 1px rgba(23, 24, 26, .55); }
.jno-tabs { display: flex; margin: 0; padding: 0; list-style: none; }
.jno-tabs li { display: flex; align-items: center; gap: .55cqi; padding: 0 1.15cqi; }
.jno-tabs li[data-on="true"] { background: #f6d048; }
.jno-ico { width: .62cqi; height: .62cqi; background: var(--jno-ink); }
.jno-ico[data-i="0"] { clip-path: polygon(50% 0, 62% 38%, 100% 38%, 70% 62%, 82% 100%, 50% 76%, 18% 100%, 30% 62%, 0 38%, 38% 38%); }
.jno-ico[data-i="1"] { border-radius: 50% 50% 0 0; }
.jno-ico[data-i="2"] { background: none; box-shadow: inset 0 0 0 .14cqi var(--jno-ink); background-image: linear-gradient(var(--jno-ink), var(--jno-ink)); background-size: .14cqi 100%; background-repeat: no-repeat; background-position: center; }
.jno-ico[data-i="3"] { transform: rotate(45deg) scale(.8); }
.jno-nav-r { margin-left: auto; display: flex; align-items: center; gap: .5cqi; padding-right: .6cqi; }
.jno-round { width: 1.25cqi; height: 1.25cqi; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(23, 24, 26, .6); position: relative; }
.jno-round::after { content: ""; position: absolute; inset: 34%; background: var(--jno-ink); }
.jno-round[data-c="y"] { background: #f6d048; }
.jno-round[data-c="p"] { background: #ff7eb0; }
.jno-round[data-c="p"]::after { border-radius: 50%; }
.jno-round[data-c="g"] { background: #37c47c; }
.jno-round[data-c="g"]::after { transform: rotate(45deg); }
.jno-contact { display: flex; align-items: center; gap: .5cqi; margin-left: .5cqi; height: 1.55cqi; padding: 0 .8cqi; border: 1px solid rgba(23, 24, 26, .7); }
.jno-contact i { width: .5cqi; height: .5cqi; background: var(--jno-ink); border-radius: 50% 50% 50% 0; }

/* ---------- the name */
.jno-hello { position: absolute; left: 50%; top: 19.2%; margin: 0; translate: -50% 0; font-family: var(--jno-hand); font-size: 2.05cqi; line-height: 1; white-space: nowrap; }
.jno-hello svg { position: absolute; left: -6%; right: -6%; bottom: -.55cqi; width: 112%; height: .7cqi; fill: none; stroke: var(--jno-ink); stroke-width: 1.3; stroke-linecap: round; }
.jno-frame {
  --fw: 27cqi; --fh: 10.4cqi; --ft: 24.6%;
  position: absolute; z-index: 6;
  left: calc(50% - var(--fw) / 2 - var(--jl, 0px)); top: calc(var(--ft) - var(--jt, 0px));
  width: calc(var(--fw) + var(--jl, 0px) + var(--jr, 0px)); height: calc(var(--fh) + var(--jt, 0px) + var(--jb, 0px));
  border: .12cqi solid var(--jno-frame);
  background: rgba(255, 255, 255, .5);
  cursor: grab; touch-action: none; outline: none;
  transition: box-shadow .25s ease;
}
.jno-frame[data-held] { cursor: grabbing; box-shadow: 0 1.4cqi 2.4cqi -1.2cqi rgba(23, 24, 26, .35); z-index: 40; }
.jno-frame:focus-visible { box-shadow: 0 0 0 .22cqi #fff, 0 0 0 .4cqi var(--jno-ink); }
.jno-name { position: absolute; inset: .95cqi 1.25cqi; margin: 0; }
.jno-name svg { display: block; width: 100%; height: 100%; fill: var(--jno-ink); overflow: visible; }
.jno-h { position: absolute; width: .78cqi; height: .78cqi; margin: -.39cqi; background: #fff; border: .12cqi solid var(--jno-frame); touch-action: none; transition: scale .2s var(--jno-spring), background .15s; }
.jno-h::after { content: ""; position: absolute; inset: -.7cqi; }
.jno-h:hover, .jno-frame[data-pull="nw"] .jno-h[data-handle="nw"], .jno-frame[data-pull="n"] .jno-h[data-handle="n"], .jno-frame[data-pull="ne"] .jno-h[data-handle="ne"], .jno-frame[data-pull="e"] .jno-h[data-handle="e"], .jno-frame[data-pull="se"] .jno-h[data-handle="se"], .jno-frame[data-pull="s"] .jno-h[data-handle="s"], .jno-frame[data-pull="sw"] .jno-h[data-handle="sw"], .jno-frame[data-pull="w"] .jno-h[data-handle="w"] { scale: 1.45; background: var(--jno-frame); }
.jno-h[data-handle="nw"] { left: 0; top: 0; cursor: nwse-resize; }
.jno-h[data-handle="n"] { left: 50%; top: 0; cursor: ns-resize; }
.jno-h[data-handle="ne"] { left: 100%; top: 0; cursor: nesw-resize; }
.jno-h[data-handle="e"] { left: 100%; top: 50%; cursor: ew-resize; }
.jno-h[data-handle="se"] { left: 100%; top: 100%; cursor: nwse-resize; }
.jno-h[data-handle="s"] { left: 50%; top: 100%; cursor: ns-resize; }
.jno-h[data-handle="sw"] { left: 0; top: 100%; cursor: nesw-resize; }
.jno-h[data-handle="w"] { left: 0; top: 50%; cursor: ew-resize; }
.jno-size { position: absolute; left: 50%; top: calc(100% + .75cqi); translate: -50% 0; padding: .22cqi .55cqi .26cqi; background: color-mix(in srgb, var(--jno-frame) 86%, #000); color: #fff; font-family: var(--jno-pixel); font-size: .68cqi; letter-spacing: .04em; white-space: nowrap; font-variant-numeric: tabular-nums; pointer-events: none; }
.jno-open { position: absolute; left: 50%; top: calc(24.6% + 10.4cqi + 3.1cqi); translate: -50% 0; margin: 0; display: flex; align-items: center; gap: .55cqi; font-family: var(--jno-pixel); font-size: .68cqi; letter-spacing: .06em; text-transform: uppercase; white-space: nowrap; }
.jno-open i { width: .5cqi; height: .5cqi; border-radius: 50%; background: #37c47c; box-shadow: 0 0 0 .22cqi rgba(55, 196, 124, .25); animation: jno-pulse 2.4s ease-in-out infinite; }
@keyframes jno-pulse { 50% { box-shadow: 0 0 0 .5cqi rgba(55, 196, 124, 0); } }

/* ---------- tape labels: a flat end and a flap that peels up */
.jno-tag {
  position: absolute; z-index: 8; font-size: .74cqi; line-height: 1; font-family: var(--jno-pixel); letter-spacing: .05em; text-transform: uppercase;
  --r: 0deg; transform: rotate(var(--r, 0deg));
  cursor: grab; touch-action: none; outline: none; white-space: nowrap; perspective: 22cqi;
}
.jno-tag[data-hand="true"] { font-family: var(--jno-hand); font-size: 1.62cqi; letter-spacing: 0; text-transform: none; }
.jno-tag[data-held] { cursor: grabbing; z-index: 40; }
.jno-tag-half { display: block; padding: .52em 1.25em .56em; background: var(--c); color: rgba(23, 24, 26, .9); background-image: linear-gradient(90deg, rgba(255, 255, 255, .25), rgba(255, 255, 255, 0) 30%, rgba(23, 24, 26, .05)); }
.jno-tag[data-hand="true"] .jno-tag-half { padding: .16em .9em .2em; }
.jno-tag-flat { clip-path: polygon(${TORN_L}, 38% 100%, 38% 0%); }
.jno-tag-flap { position: absolute; inset: 0; clip-path: polygon(38% 0%, 38% 100%, ${TORN_R}); transform-origin: 38% 50%; transition: transform .5s var(--jno-spring), filter .4s ease; }
.jno-tag-sh { position: absolute; inset: 12% 2% -6% 38%; background: rgba(23, 24, 26, .28); filter: blur(.35cqi); opacity: 0; transform-origin: 0 50%; transition: opacity .35s ease, transform .5s var(--jno-spring); }
.jno-tag:hover .jno-tag-flap, .jno-tag:focus-visible .jno-tag-flap, .jno-tag[data-peel] .jno-tag-flap, .jno-tag[data-held] .jno-tag-flap { transform: rotateY(-52deg) rotateZ(-3deg) translateY(-.06cqi); filter: brightness(1.08); }
.jno-tag:hover .jno-tag-sh, .jno-tag:focus-visible .jno-tag-sh, .jno-tag[data-peel] .jno-tag-sh, .jno-tag[data-held] .jno-tag-sh { opacity: 1; transform: scaleX(.8) translate(.2cqi, .25cqi); }
.jno-tag:focus-visible .jno-tag-flat { box-shadow: inset 0 0 0 .14cqi var(--jno-ink); }
.jno-tag[data-k="t1"] { left: 33.4%; top: 16.6%; --r: -3deg; }
.jno-tag[data-k="t2"] { left: 59.6%; top: 17.2%; --r: 2.5deg; }
.jno-tag[data-k="t3"] { left: 23.8%; top: 36.6%; --r: -5deg; }
.jno-tag[data-k="t4"] { left: 64.8%; top: 38%; --r: 4deg; }
.jno-arrow { position: absolute; z-index: 5; width: 4.2cqi; height: 2.8cqi; fill: none; stroke: var(--jno-ink); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.jno-arrow[data-k="a1"] { left: 35.4%; top: 20.2%; width: 3.2cqi; height: 2.2cqi; }
.jno-arrow[data-k="a2"] { left: 61.2%; top: 21.4%; width: 3.4cqi; height: 2.3cqi; }
.jno-arrow[data-k="a3"] { left: 33%; top: 33.4%; width: 3.2cqi; height: 2.2cqi; }

/* ---------- the statement and the button */
.jno-line { position: absolute; left: 50%; top: 50.4%; translate: -50% 0; margin: 0; display: grid; justify-items: center; font-size: 2.56cqi; font-weight: 600; line-height: 1.16; letter-spacing: -.022em; white-space: nowrap; }
.jno-line > span { display: flex; align-items: center; gap: .32em; }
.jno-st { display: inline-block; width: .82em; height: .82em; flex: none; }
.jno-st-ring { border-radius: 50%; background: radial-gradient(circle, #17181a 0 22%, #f1f2ee 23% 38%, #37c47c 39% 62%, #17181a 63% 71%, transparent 72%); animation: jno-turn 9s linear infinite; }
.jno-st-flower { animation: jno-turn 12s steps(8) infinite reverse; }
@keyframes jno-turn { to { rotate: 360deg; } }
.jno-cta { position: absolute; left: 50%; top: 63.2%; translate: -50% 0; display: flex; align-items: center; gap: .7cqi; height: 2.7cqi; padding: 0 1.15cqi 0 .55cqi; border: 0; border-radius: 0; background: var(--jno-ink); color: #fff; font-family: var(--jno-pixel); font-size: .74cqi; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; box-shadow: .28cqi .28cqi 0 rgba(23, 24, 26, .18); transition: translate .16s ease, box-shadow .16s ease; }
.jno-cta i { display: grid; place-items: center; width: 1.6cqi; height: 1.6cqi; background: #2f6bff; }
.jno-cta i svg { width: 62%; height: 62%; }
.jno-cta:hover { translate: calc(-50% - .1cqi) -.1cqi; box-shadow: .42cqi .42cqi 0 rgba(23, 24, 26, .2); }
.jno-cta:active { translate: calc(-50% + .18cqi) .18cqi; box-shadow: .08cqi .08cqi 0 rgba(23, 24, 26, .2); }
.jno-cta:focus-visible { outline: .16cqi solid #2f6bff; outline-offset: .22cqi; }

/* ---------- polaroids: they hang from their tape */
.jno-pol {
  --w: 13.4cqi;
  position: absolute; z-index: 10; width: var(--w); padding: .68cqi .68cqi 0; background: #fdfdfb;
  --r: 0deg; transform: rotate(var(--r, 0deg)); transform-origin: 50% 1%;
  box-shadow: 0 0 0 1px rgba(23, 24, 26, .05), 0 .1cqi .2cqi rgba(23, 24, 26, .1), 0 1cqi 1.6cqi -1cqi rgba(23, 24, 26, .32);
  cursor: grab; touch-action: none; outline: none; transition: box-shadow .25s ease;
}
.jno-pol[data-held] { cursor: grabbing; z-index: 40; box-shadow: 0 0 0 1px rgba(23, 24, 26, .05), 0 .3cqi .5cqi rgba(23, 24, 26, .1), 0 2.4cqi 3cqi -1.2cqi rgba(23, 24, 26, .4); }
.jno-pol:focus-visible { box-shadow: 0 0 0 .2cqi #fff, 0 0 0 .38cqi var(--jno-ink); }
.jno-pol-pic { display: block; aspect-ratio: 1; overflow: hidden; background: #d9dad5; box-shadow: inset 0 0 0 1px rgba(23, 24, 26, .08); }
.jno-pol-pic img { display: block; width: 100%; height: 100%; object-fit: cover; pointer-events: none; filter: saturate(.94) contrast(1.02); }
.jno-pol-cap { display: block; padding: .5cqi 0 .62cqi; text-align: center; font-family: var(--jno-hand); font-size: 1.36cqi; line-height: 1; color: rgba(23, 24, 26, .78); white-space: nowrap; }
.jno-tape { position: absolute; left: 50%; top: -1.05cqi; width: 5cqi; height: 1.75cqi; margin-left: -2.5cqi; rotate: -4deg; font-size: 1cqi; background: var(--c); background-image: linear-gradient(90deg, rgba(255, 255, 255, .3), rgba(255, 255, 255, 0) 40%, rgba(23, 24, 26, .05)); clip-path: polygon(${TORN_L}, ${TORN_R}); }
.jno-pol[data-k="p1"] { left: 8.2%; top: 37%; --r: -5deg; }
.jno-pol[data-k="p2"] { left: 78.2%; top: 15.5%; --r: 4.5deg; }
.jno-pol[data-k="p2"] .jno-tape { rotate: 5deg; }
.jno-pol[data-k="p3"] { left: 71.6%; top: 55%; --r: -3deg; --w: 12.2cqi; }
.jno-pol[data-k="p3"] .jno-tape { rotate: -9deg; left: 30%; }

/* ---------- torn notes */
.jno-note {
  position: absolute; z-index: 9; width: 9.8cqi; padding: .8cqi .95cqi .85cqi; font-size: 1cqi; background: var(--c);
  background-image: linear-gradient(180deg, rgba(255, 255, 255, .28), rgba(255, 255, 255, 0) 40%);
  clip-path: polygon(${TORN_L}, ${TORN_R});
  --r: 0deg; transform: rotate(var(--r, 0deg));
  display: grid; gap: .22cqi; cursor: grab; touch-action: none; outline: none;
  filter: drop-shadow(0 .5cqi .5cqi rgba(23, 24, 26, .14));
  transition: filter .25s ease;
}
.jno-note[data-held] { cursor: grabbing; z-index: 40; filter: drop-shadow(0 1.3cqi 1cqi rgba(23, 24, 26, .24)); }
.jno-note:focus-visible b { text-decoration: underline; text-decoration-thickness: .14cqi; text-underline-offset: .2cqi; }
.jno-note b { font-size: 2cqi; font-weight: 600; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.jno-note span { font-size: .86cqi; font-weight: 500; line-height: 1.15; }
.jno-note em { font-family: var(--jno-pixel); font-style: normal; font-size: .56cqi; letter-spacing: .06em; text-transform: uppercase; opacity: .62; }
.jno-note[data-k="n1"] { left: 33.2%; top: 77.6%; --r: -3deg; }
.jno-note[data-k="n2"] { left: 44.8%; top: 80%; --r: 2deg; }
.jno-note[data-k="n3"] { left: 56.4%; top: 77.2%; --r: -1.5deg; }

/* ---------- the sticker */
.jno-smile { position: absolute; z-index: 9; left: 19.2%; top: 70.5%; width: 6.6cqi; height: 6.6cqi; --r: -9deg; transform: rotate(var(--r, 0deg)); cursor: grab; touch-action: none; outline: none; filter: drop-shadow(0 .5cqi .45cqi rgba(23, 24, 26, .2)); transition: filter .25s ease, scale .35s var(--jno-spring); }
.jno-smile[data-held] { cursor: grabbing; z-index: 40; filter: drop-shadow(0 1.3cqi 1cqi rgba(23, 24, 26, .28)); }
.jno-smile:focus-visible { outline: .16cqi dashed var(--jno-ink); outline-offset: .3cqi; border-radius: 50%; }
.jno-smile svg { display: block; width: 100%; height: 100%; overflow: visible; }
.jno-smile-bg { fill: #f6d048; stroke: var(--jno-ink); stroke-width: 1; stroke-linejoin: round; }
.jno-smile g { fill: var(--jno-ink); }
.jno-eye { transform-box: fill-box; transform-origin: 50% 100%; transition: transform .12s ease; }
.jno-smile[data-wink] { scale: 1.12; }
.jno-smile[data-wink] .jno-eye-r, .jno-smile:hover .jno-eye-r { transform: scaleY(.17); }
.jno-hint { position: absolute; left: 9.4%; top: 82.4%; margin: 0; rotate: -6deg; font-family: var(--jno-hand); font-size: 1.62cqi; line-height: 1; color: rgba(23, 24, 26, .7); white-space: nowrap; pointer-events: none; }
.jno-hint svg { position: absolute; left: 86%; top: -78%; width: 3.6cqi; height: 2.2cqi; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; rotate: -38deg; }

/* ---------- the phone: recomposed */
@container (max-width: 700px) {
  .jno-paper { background-size: 100% 6.4cqi; background-position: 0 1cqi; }
  .jno-root[data-paper="grid"] .jno-paper { background-size: 6.4cqi 6.4cqi; }
  .jno-margin { left: 5cqi; }
  .jno-nav { left: 4cqi; right: 4cqi; top: 4cqi; height: 10cqi; font-size: 2.5cqi; }
  .jno-dot { width: 10cqi; }
  .jno-dot i { width: 4.2cqi; height: 4.2cqi; }
  .jno-tabs li { gap: 1.6cqi; padding: 0 3.4cqi; }
  .jno-tabs li[data-i="1"], .jno-tabs li[data-i="3"] { display: none; }
  .jno-ico { width: 2.2cqi; height: 2.2cqi; }
  .jno-ico[data-i="2"] { box-shadow: inset 0 0 0 .5cqi var(--jno-ink); background-size: .5cqi 100%; }
  .jno-round { display: none; }
  .jno-nav-r { padding-right: 2cqi; }
  .jno-contact { height: 6cqi; padding: 0 2.6cqi; gap: 1.6cqi; margin: 0; }
  .jno-contact i { width: 1.8cqi; height: 1.8cqi; }
  .jno-hello { top: 15.2%; font-size: 7.4cqi; }
  .jno-hello svg { bottom: -1.8cqi; height: 2.4cqi; }
  .jno-frame { --fw: 62cqi; --fh: 24cqi; --ft: 20.6%; border-width: .42cqi; }
  .jno-frame:focus-visible { box-shadow: 0 0 0 .7cqi #fff, 0 0 0 1.3cqi var(--jno-ink); }
  .jno-name { inset: 2.3cqi 3cqi; }
  .jno-h { width: 2.7cqi; height: 2.7cqi; margin: -1.35cqi; border-width: .42cqi; }
  .jno-h::after { inset: -2.6cqi; }
  .jno-size { top: calc(100% + 2.4cqi); padding: .8cqi 1.9cqi .9cqi; font-size: 2.4cqi; }
  .jno-open { top: calc(20.6% + 24cqi + 10cqi); gap: 1.8cqi; font-size: 2.3cqi; }
  .jno-open i { width: 1.7cqi; height: 1.7cqi; }
  .jno-tag { font-size: 2.5cqi; perspective: 70cqi; }
  .jno-tag[data-hand="true"] { font-size: 5.6cqi; }
  .jno-tag-sh { filter: blur(1cqi); }
  .jno-tag[data-k="t1"] { left: 6%; top: 12.6%; --r: -5deg; }
  .jno-tag[data-k="t2"], .jno-tag[data-k="t3"] { display: none; }
  .jno-tag[data-k="t4"] { left: 64.5%; top: 11.4%; --r: 5deg; }
  .jno-arrow { display: none; }
  .jno-line { top: 44.6%; font-size: 7.3cqi; line-height: 1.14; white-space: normal; width: 86cqi; }
  .jno-line > span { display: block; text-align: center; }
  .jno-st { vertical-align: -.1em; }
  .jno-cta { top: 59.6%; height: 10.4cqi; gap: 2.6cqi; padding: 0 4.4cqi 0 2.1cqi; font-size: 2.8cqi; box-shadow: 1cqi 1cqi 0 rgba(23, 24, 26, .18); }
  .jno-cta i { width: 6.2cqi; height: 6.2cqi; }
  .jno-pol { --w: 39cqi; padding: 2cqi 2cqi 0; }
  .jno-pol-cap { padding: 1.5cqi 0 1.9cqi; font-size: 4.6cqi; }
  .jno-tape { top: -3.2cqi; width: 15cqi; height: 5.2cqi; margin-left: -7.5cqi; font-size: 3cqi; }
  .jno-pol[data-k="p1"] { left: 7%; top: 72.4%; --r: -6deg; }
  .jno-pol[data-k="p2"] { left: 53%; top: 70.6%; --r: 5deg; }
  .jno-pol[data-k="p3"] { display: none; }
  .jno-note { display: none; }
  .jno-smile { left: 41.5%; top: 66.8%; width: 15cqi; height: 15cqi; z-index: 12; }
  .jno-hint { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .jno-open i, .jno-st-ring, .jno-st-flower { animation: none; }
  .jno-tag-flap, .jno-tag-sh, .jno-h, .jno-cta, .jno-smile, .jno-eye { transition-duration: 1ms; }
  .jno-tag:hover .jno-tag-flap, .jno-tag:focus-visible .jno-tag-flap, .jno-tag[data-held] .jno-tag-flap { transform: none; filter: none; }
  .jno-tag:hover .jno-tag-sh, .jno-tag:focus-visible .jno-tag-sh, .jno-tag[data-held] .jno-tag-sh { opacity: 0; }
}
`;
