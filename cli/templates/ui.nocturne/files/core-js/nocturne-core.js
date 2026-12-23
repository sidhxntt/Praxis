/**
 * NOCTURNE · website hero, the framework-free core
 *
 * The first screen of a streaming service for slow, beautiful films, and the
 * film is already playing. One picture fills the page and moves like a dolly
 * shot: the landscape pushes in, the two women in the foreground come nearer
 * a little faster, haze drifts over the horizon, a few birds cross, dust
 * hangs in the last light and the grain never sits still. Under the title a
 * thin line fills; when it is full the page cuts to the next film: the new
 * picture wipes in behind a soft light leak, the title's letters roll up and
 * the new ones roll in, the rating and the minutes count to their new values
 * and the trailer thumbnail swaps.
 *
 * Previous and Next do the same by hand (arrow keys too). The pointer parts
 * the planes. Point at the trailer thumbnail and it plays. "Play film" draws
 * the cinema bars in for a moment, then gives the page back.
 *
 * This file is the whole hero: its markup (render), its CSS, the loop, the
 * events and the cleanup (mount). The React, Vue, Astro and Angular
 * components beside it only render the markup and mount it. No framework, no
 * dependency. The typeface is self-hosted: the CSS loads it from /fonts/.
 *
 *   const hero = mount(element, { accent: "#9fd4ff", pace: 6, onPlay: (title) => player.open(title) });
 *   hero.update({ brand: "Nightfall" });
 *   hero.destroy();
 *
 * Props
 *   brand    the wordmark                                  "Nocturne"
 *   accent   the progress line and the small lights        "#ffb561"
 *   pace     seconds a film stays before the cut           4.5
 *   haze     how much haze drifts over the picture, 0–1    0.6
 *   salt     picture of film 1 (the scene)                 "/design/websites/nocturne/salt.webp"
 *   sisters  film 1's foreground, a transparent cut-out    "/design/websites/nocturne/sisters.webp"
 *   tide     picture of film 2                             "/design/websites/nocturne/tide.webp"
 *   north    picture of film 3                             "/design/websites/nocturne/north.webp"
 *   sound    a tiny synthesized click on the keys          false
 *   onPlay   called with the film's title on "Play film" (the element also
 *            dispatches a bubbling "nocturne:play" event, detail { title })
 *
 * Fills its container's width; height is var(--design-h, 100svh), never under
 * 640px. Responsive by container query: on a phone the picture fills the
 * screen, the title block sits at the bottom and Previous / Next are two
 * round keys.
 * Everything pauses off screen and in a hidden tab. It plays by itself; after
 * a press or a key it waits six seconds before it goes on.
 * Reduced motion: one finished, still frame; Previous / Next swap the film at once.
 * Keyboard: every control is a real button; Left / Right arrows change the
 * film while focus is inside the page.
 * Sound: off unless `sound` is set; then silent until the visitor interacts and
 * <html data-cd-mute="1">. The AudioContext is created on the first sound.
 */
export const DEFAULTS = {
    brand: "Nocturne",
    accent: "#ffb561",
    pace: 4.5,
    haze: 0.6,
    salt: "/design/websites/nocturne/salt.webp",
    sisters: "/design/websites/nocturne/sisters.webp",
    tide: "/design/websites/nocturne/tide.webp",
    north: "/design/websites/nocturne/north.webp",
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
const FILMS = [
    {
        title: "The Salt Road",
        line: "Two sisters drive a lighthouse lamp across a dried sea.",
        rating: 8.4,
        minutes: 118,
        date: "March 2026",
        pos: "50% 12%",
        posPhone: "78% 50%",
        org: "60% 30%",
        thumb: [-191, -240],
        leak: "255, 176, 110",
    },
    {
        title: "Low Tide, Late Summer",
        line: "A swimming teacher keeps one glass room open after the season ends.",
        rating: 7.9,
        minutes: 96,
        date: "August 2025",
        pos: "50% 50%",
        posPhone: "68% 50%",
        org: "62% 44%",
        thumb: [-208, -127],
        leak: "255, 206, 170",
    },
    {
        title: "A House with No North",
        line: "A surveyor's child maps the one stone the village will not name.",
        rating: 8.8,
        minutes: 131,
        date: "October 2026",
        pos: "50% 48%",
        posPhone: "81% 50%",
        org: "70% 46%",
        thumb: [-131, -238],
        leak: "255, 150, 178",
    },
];
const NAV = ["Films", "Series", "Collections", "Directors", "Journal"];
const CUT = 1150; // ms: the wipe, the leak and the rolling letters
const REST = 6000; // ms: self-play waits this long after a real touch
/* Fixed data for the small things that drift, so the server and the browser draw the same. */
const BIRDS = [
    { x: 0, y: 14, s: 1, d: 0 },
    { x: 34, y: 0, s: 0.8, d: -0.21 },
    { x: 58, y: 26, s: 0.9, d: -0.38 },
    { x: 96, y: 8, s: 0.7, d: -0.12 },
    { x: 124, y: 30, s: 0.6, d: -0.3 },
    { x: 150, y: 16, s: 0.75, d: -0.44 },
];
const MOTES = [
    { x: 8, y: 78, s: 5, t: 9, d: -1 },
    { x: 17, y: 64, s: 3, t: 12, d: -5 },
    { x: 29, y: 86, s: 4, t: 10, d: -3 },
    { x: 41, y: 70, s: 3, t: 13, d: -8 },
    { x: 52, y: 82, s: 6, t: 11, d: -2 },
    { x: 63, y: 60, s: 3, t: 14, d: -9 },
    { x: 71, y: 88, s: 4, t: 9, d: -6 },
    { x: 83, y: 72, s: 5, t: 12, d: -4 },
    { x: 92, y: 62, s: 3, t: 10, d: -7 },
];
/* Sound: a tiny synthesized click, made in the browser. Silent when `sound`
   is false, when <html data-cd-mute="1">, and until the visitor has interacted.
   Delete this and its calls to make the page silent. */
function blipMaker(isOn) {
    let ctx = null;
    const play = (f, to, d = 0.045, g = 0.035) => {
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
            const amp = a.createGain();
            amp.gain.setValueAtTime(0.0001, t);
            amp.gain.exponentialRampToValueAtTime(Math.min(g, 0.06), t + 0.004);
            amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
            amp.connect(a.destination);
            const o = a.createOscillator();
            o.type = "sine";
            o.frequency.setValueAtTime(f, t);
            o.frequency.exponentialRampToValueAtTime(to, t + d);
            o.connect(amp);
            o.start(t);
            o.stop(t + d + 0.01);
        }
        catch {
            /* no sound is fine */
        }
    };
    const close = () => void ctx?.close().catch(() => { });
    return { play, close };
}
const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pad = (n) => String(n).padStart(2, "0");
/** The root's custom properties, as the React component's style prop wrote them. */
function vars(s, film) {
    return {
        "--nct-accent": s.accent,
        "--nct-pace": `${secsOf(s)}s`,
        "--nct-haze": String(Math.round(Math.min(1, Math.max(0, s.haze)) * 100) / 100),
        "--nct-leak": film.leak,
    };
}
const secsOf = (s) => Math.min(12, Math.max(2, s.pace || 4.5));
const srcsOf = (s) => [s.salt, s.tide, s.north];
/* A title as words of single letters, so each letter can roll on its own. */
function letters(text) {
    const words = text.split(" ");
    let n = 0;
    return words
        .map((w, wi) => `<span class="nct-w">`
        + Array.from(w).map((c) => `<span class="nct-c" style="--i:${n++}">${escapeHtml(c)}</span>`).join("")
        + (wi < words.length - 1 ? " " : "") // a no-break space, as in the original
        + `</span>`)
        .join("");
}
/* The parts that are drawn anew for every film (React gave them a key). */
const thumbHtml = (film, src) => `<button type="button" class="nct-thumb" aria-label="${escapeHtml(`Play the trailer of ${film.title}`)}">`
    + `<span class="nct-thumb-pan"><img src="${escapeHtml(src)}" alt="" draggable="false" style="left:${film.thumb[0]}%;top:${film.thumb[1]}%"/></span>`
    + `<span class="nct-ring" aria-hidden="true"><svg viewBox="0 0 44 44">`
    + `<circle class="nct-ring-bg" cx="22" cy="22" r="19"></circle>`
    + `<circle class="nct-ring-go" cx="22" cy="22" r="19" pathLength="100"></circle>`
    + `<path class="nct-ring-play" d="M18.6 15.6v12.8L29 22Z"></path>`
    + `</svg></span>`
    + `<span class="nct-thumb-tag">Trailer</span>`
    + `</button>`;
const metaLabel = (film) => `${film.rating} out of 10, ${film.minutes} minutes, ${film.date}`;
const dateHtml = (film) => `<span class="nct-date">${escapeHtml(film.date)}</span>`;
const titleHtml = (film, cls) => `<span class="nct-tl ${cls}" aria-hidden="true">${letters(film.title)}</span>`;
const countHtml = (cur) => `<b>${pad(cur + 1)}</b>`;
const lineHtml = (film, roll) => `<p class="nct-line" data-roll="${roll}">${escapeHtml(film.line)}</p>`;
const statusText = (film, playing) => (playing ? `Playing ${film.title}` : `${film.title}. ${film.line}`);
/**
 * The hero's markup, as HTML: what the server sends (Next.js, Astro) and what
 * mount writes into an empty element. Pure, so it runs on the server.
 */
export function render(props = {}) {
    const s = settings(props);
    const film = FILMS[0];
    const srcs = srcsOf(s);
    const style = Object.entries(vars(s, film)).map(([k, v]) => `${k}:${v}`).join(";");
    const films = FILMS.map((f, i) => `<div class="nct-film" data-state="${i === 0 ? "on" : "idle"}" data-wipe="0" style="--pos:${f.pos};--pos-s:${f.posPhone};--org:${f.org}">`
        + `<div class="nct-par"><img class="nct-plate" src="${escapeHtml(srcs[i])}" alt="" draggable="false" decoding="async"/></div>`
        + (i === 0 ? `<div class="nct-forepar"><img class="nct-fore" src="${escapeHtml(s.sisters)}" alt="" draggable="false" decoding="async"/></div>` : "")
        + `</div>`).join("");
    const birds = BIRDS.map((b) => {
        const px = (n) => (n === 0 ? "0" : `${n}px`);
        return `<svg viewBox="0 0 24 10" style="left:${px(b.x)};top:${px(b.y)};width:${px(Math.round(22 * b.s))};animation-delay:${b.d}s"><path d="M1 8 Q6.5 0.5 12 7 Q17.5 0.5 23 8"></path></svg>`;
    }).join("");
    const motes = MOTES.map((m) => `<i style="left:${m.x}%;top:${m.y}%;width:${m.s}px;height:${m.s}px;animation-duration:${m.t}s;animation-delay:${m.d}s"></i>`).join("");
    const brand = escapeHtml(s.brand);
    return `<div class="nct-root" style="${escapeHtml(style)}" data-live="true" data-playing="false">`
        + `<style>${css}</style>`
        + `<div class="nct-stage" aria-hidden="true">`
        + films
        + `<div class="nct-haze"><i></i><i></i></div>`
        + `<div class="nct-birds"><div class="nct-flock">${birds}</div></div>`
        + `<div class="nct-motes">${motes}</div>`
        + `<div class="nct-shade"></div>`
        + `<div class="nct-grain"></div>`
        + `</div>`
        + `<header class="nct-nav">`
        + `<a class="nct-logo" href="#" aria-label="${brand}">`
        + `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.6"></circle><path d="M2.8 13.2h18.4a9.2 9.2 0 0 1-18.4 0Z" fill="currentColor"></path></svg>`
        + `<span>${brand}</span>`
        + `</a>`
        + `<nav class="nct-links" aria-label="Sections">`
        + NAV.map((n, i) => `<a href="#"${i === 0 ? ` aria-current="page"` : ""}>${n}</a>`).join("")
        + `</nav>`
        + `<div class="nct-tools">`
        + `<button type="button" class="nct-search" aria-label="Search films"><span>Search</span>`
        + `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.6"></circle><path d="m13.4 13.4 3.6 3.6"></path></svg>`
        + `</button>`
        + `<button type="button" class="nct-me" aria-label="Your account">`
        + `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="7.2" r="3.2"></circle><path d="M3.8 17c.7-3.1 3.2-4.9 6.2-4.9s5.5 1.8 6.2 4.9"></path></svg>`
        + `</button>`
        + `</div>`
        + `</header>`
        + `<div class="nct-copy" data-roll="false">`
        + thumbHtml(film, srcs[0])
        + `<ul class="nct-meta" aria-label="${escapeHtml(metaLabel(film))}">`
        + `<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2.6 2.3 4.7 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.7Z"></path></svg>`
        + `<span><span class="nct-num">${film.rating.toFixed(1)}</span>/10</span></li>`
        + `<li><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.4"></circle><path d="M10 5.8V10l2.8 1.8"></path></svg>`
        + `<span><span class="nct-num">${film.minutes}</span> min</span></li>`
        + `<li><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="4.4" width="14" height="12.6" rx="2.4"></rect><path d="M3 8.4h14M6.8 2.6v3.2M13.2 2.6v3.2"></path></svg>`
        + dateHtml(film)
        + `</li>`
        + `</ul>`
        + `<h1 class="nct-title" aria-label="${escapeHtml(film.title)}" data-roll="false">${titleHtml(film, "nct-in")}</h1>`
        + `<div class="nct-prog" aria-hidden="true">`
        + `<span class="nct-track"><span class="nct-fill"></span></span>`
        + `<span class="nct-count">${countHtml(0)} / ${pad(FILMS.length)}</span>`
        + `</div>`
        + lineHtml(film, false)
        + `<div class="nct-acts">`
        + `<button type="button" class="nct-play"><span class="nct-play-dot" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4 2.6v6.8L9.6 6Z"></path></svg></span>Play film</button>`
        + `<button type="button" class="nct-more">More about it</button>`
        + `</div>`
        + `<div class="nct-steps">`
        + `<button type="button" aria-label="Previous film"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.8 3.4 5.2 8l4.6 4.6"></path></svg><span>Previous</span></button>`
        + `<button type="button" aria-label="Next film"><span>Next</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.2 3.4 10.8 8l-4.6 4.6"></path></svg></button>`
        + `</div>`
        + `</div>`
        + `<div class="nct-bars" aria-hidden="true"><i></i><i></i><span>Now playing <b>${escapeHtml(film.title)}</b></span></div>`
        + `<span class="nct-sr" role="status">${escapeHtml(statusText(film, false))}</span>`
        + `</div>`;
}
/** One element made from HTML (the keyed parts the React component drew anew). */
function fromHtml(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    return t.content.firstElementChild;
}
/**
 * Brings the hero to life inside `host`: on the markup render wrote there (by
 * the server or a framework), or, when `host` is empty, on markup it writes.
 */
export function mount(host, props = {}) {
    let s = settings(props);
    const created = !host.querySelector(".nct-root");
    if (created)
        host.innerHTML = render(s);
    const el = host.querySelector(".nct-root");
    const q = (sel) => el.querySelector(sel);
    const films = Array.from(el.querySelectorAll(".nct-film"));
    const plates = Array.from(el.querySelectorAll(".nct-plate"));
    const fore = el.querySelector(".nct-fore");
    const shade = q(".nct-shade");
    const logo = q(".nct-logo");
    const logoText = q(".nct-logo > span");
    const copy = q(".nct-copy");
    const meta = q(".nct-meta");
    const title = q(".nct-title");
    const bar = q(".nct-fill");
    const count = q(".nct-count");
    const nums = el.querySelectorAll(".nct-num");
    const rateEl = nums[0];
    const minEl = nums[1];
    const steps = Array.from(el.querySelectorAll(".nct-steps button"));
    const nowTitle = q(".nct-bars b");
    const sr = q(".nct-sr");
    const sound = blipMaker(() => s.sound);
    const blip = sound.play;
    // What React kept in state: which film is on, the one leaving, the cut's direction and count.
    let cur = 0;
    let prev = null;
    let dir = 1;
    let seq = 0;
    let playing = false;
    // what the loop needs
    const st = { cur: 0, busy: false, t0: 0, rest: 0, playing: false, shownR: FILMS[0].rating, shownM: FILMS[0].minutes, fromR: FILMS[0].rating, fromM: FILMS[0].minutes, tw: 0, px: 0, py: 0, tx: 0, ty: 0, over: false, secs: secsOf(s), next: 0 };
    const timers = [];
    const now = () => performance.now();
    const setVars = () => {
        for (const [k, v] of Object.entries(vars(s, FILMS[cur])))
            el.style.setProperty(k, v);
    };
    // Draws what changed since the last paint, as React's render did.
    const drawn = { cur: 0, seq: 0, out: null };
    const paint = () => {
        const film = FILMS[cur];
        const roll = String(seq > 0);
        films.forEach((f, i) => {
            f.setAttribute("data-state", i === cur ? "on" : i === prev ? "off" : "idle");
            f.setAttribute("data-wipe", String(i === cur && seq > 0 ? dir : 0));
        });
        setVars();
        if (seq !== drawn.seq) {
            el.querySelector(".nct-leak")?.remove();
            if (seq > 0) {
                const leak = document.createElement("div");
                leak.className = "nct-leak";
                leak.setAttribute("data-dir", String(dir));
                shade.before(leak);
            }
        }
        copy.setAttribute("data-roll", roll);
        if (cur !== drawn.cur) {
            el.querySelector(".nct-thumb")?.replaceWith(fromHtml(thumbHtml(film, srcsOf(s)[cur])));
            el.querySelector(".nct-date")?.replaceWith(fromHtml(dateHtml(film)));
            count.querySelector("b")?.replaceWith(fromHtml(countHtml(cur)));
            el.querySelector(".nct-line")?.replaceWith(fromHtml(lineHtml(film, seq > 0)));
        }
        meta.setAttribute("aria-label", metaLabel(film));
        title.setAttribute("aria-label", film.title);
        title.setAttribute("data-roll", roll);
        if (seq !== drawn.seq)
            title.querySelector(".nct-in")?.replaceWith(fromHtml(titleHtml(film, "nct-in")));
        const out = prev !== null ? `o${seq}` : null;
        if (out !== drawn.out) {
            title.querySelector(".nct-out")?.remove();
            if (prev !== null)
                title.prepend(fromHtml(titleHtml(FILMS[prev], "nct-out")));
        }
        nowTitle.textContent = film.title;
        sr.textContent = statusText(film, playing);
        el.setAttribute("data-playing", String(playing));
        drawn.cur = cur;
        drawn.seq = seq;
        drawn.out = out;
    };
    // Test DOMs (jsdom) have no matchMedia or requestAnimationFrame: they get the still frame.
    const hasRaf = typeof requestAnimationFrame === "function";
    const calm = typeof window.matchMedia !== "function" || !hasRaf
        || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // the numbers count to the film's own
    const countUp = (t) => {
        const f = FILMS[st.cur];
        if (st.shownR !== f.rating || st.shownM !== f.minutes) {
            const k = calm ? 1 : Math.min(1, (t - st.tw) / 760);
            const e = 1 - Math.pow(1 - k, 3);
            st.shownR = k >= 1 ? f.rating : st.fromR + (f.rating - st.fromR) * e;
            st.shownM = k >= 1 ? f.minutes : st.fromM + (f.minutes - st.fromM) * e;
            rateEl.textContent = st.shownR.toFixed(1);
            minEl.textContent = String(Math.round(st.shownM));
        }
    };
    const go = (to, d) => {
        if (st.busy) {
            st.next = d; // pressed during a cut: it goes on from there when the cut is done
            return;
        }
        const n = (to + FILMS.length) % FILMS.length;
        if (n === st.cur)
            return;
        st.busy = true;
        prev = st.cur;
        cur = n;
        dir = d;
        seq += 1;
        st.cur = n;
        st.t0 = now();
        st.fromR = st.shownR;
        st.fromM = st.shownM;
        st.tw = st.t0;
        bar.style.transform = "scaleX(0)";
        paint();
        if (!hasRaf)
            countUp(st.t0);
        timers.push(window.setTimeout(() => {
            st.busy = false;
            prev = null;
            const next = st.next;
            st.next = 0;
            if (next)
                go(st.cur + next, next);
            else
                paint();
        }, CUT));
    };
    /* The loop: the parallax, the progress line, the counting numbers. */
    let raf = 0;
    let seen = true;
    let last = 0;
    st.t0 = now();
    const tick = (t) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(64, t - (last || t));
        last = t;
        countUp(t);
        if (calm)
            return;
        // the planes part: under the pointer, or along a slow path of their own
        const ts = t / 1000;
        if (!st.over) {
            // a slow ellipse, so the picture never comes to rest
            st.tx = Math.sin(ts * 0.62) * 1;
            st.ty = Math.cos(ts * 0.62) * 0.8;
        }
        const ease = 1 - Math.pow(0.0025, dt / 1000);
        st.px += (st.tx - st.px) * ease;
        st.py += (st.ty - st.py) * ease;
        el.style.setProperty("--px", st.px.toFixed(3));
        el.style.setProperty("--py", st.py.toFixed(3));
        // the line under the title; a touch makes it wait
        if (st.playing || st.busy || t < st.rest) {
            st.t0 += dt;
        }
        else {
            const p = Math.min(1, Math.max(0, (t - st.t0) / (st.secs * 1000)));
            bar.style.transform = `scaleX(${p.toFixed(4)})`;
            if (p >= 1)
                go(st.cur + 1, 1);
        }
    };
    const start = () => {
        if (!hasRaf || raf || !seen || document.hidden)
            return;
        last = 0;
        raf = requestAnimationFrame(tick);
        el.setAttribute("data-live", "true");
    };
    const stop = () => {
        if (raf)
            cancelAnimationFrame(raf);
        raf = 0;
        el.setAttribute("data-live", "false");
    };
    const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([e]) => {
        seen = e?.isIntersecting ?? true;
        if (seen)
            start();
        else
            stop();
    });
    io?.observe(el);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", vis);
    start();
    const touch = () => {
        const t = now();
        st.rest = t + REST;
        st.t0 = t; // the loop holds it there while it rests
        bar.style.transform = "scaleX(0)";
    };
    const step = (d) => {
        touch();
        blip(d > 0 ? 620 : 480, d > 0 ? 880 : 340);
        go(st.cur + d, d);
    };
    const play = () => {
        touch();
        if (st.playing)
            return;
        blip(300, 620, 0.07, 0.04);
        st.playing = true;
        playing = true;
        paint();
        const playingTitle = FILMS[st.cur].title;
        s.onPlay?.(playingTitle);
        host.dispatchEvent(new CustomEvent("nocturne:play", { bubbles: true, detail: { title: playingTitle } }));
        // a demo: the page comes back by itself. Remove the timer to keep the bars in.
        timers.push(window.setTimeout(() => {
            st.playing = false;
            playing = false;
            paint();
        }, 2600));
    };
    const onKey = (e) => {
        if (e.key === "ArrowRight") {
            e.preventDefault();
            step(1);
        }
        else if (e.key === "ArrowLeft") {
            e.preventDefault();
            step(-1);
        }
    };
    const onMove = (e) => {
        if (e.pointerType !== "mouse")
            return;
        const r = el.getBoundingClientRect();
        st.over = true;
        st.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
        st.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    };
    const onLeave = () => {
        st.over = false;
    };
    const onClick = (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target)
            return;
        if (target.closest(".nct-logo, .nct-links a"))
            e.preventDefault();
        else if (target.closest(".nct-thumb, .nct-play"))
            play();
        else {
            const b = target.closest(".nct-steps button");
            if (b === steps[0])
                step(-1);
            else if (b === steps[1])
                step(1);
        }
    };
    el.addEventListener("keydown", onKey);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick);
    return {
        update(next) {
            const previous = s;
            s = settings(next);
            st.secs = secsOf(s);
            setVars();
            if (s.brand !== previous.brand) {
                logo.setAttribute("aria-label", s.brand);
                logoText.textContent = s.brand;
            }
            const srcs = srcsOf(s);
            plates.forEach((img, i) => {
                if (img.getAttribute("src") !== srcs[i])
                    img.setAttribute("src", srcs[i]);
            });
            if (fore && fore.getAttribute("src") !== s.sisters)
                fore.setAttribute("src", s.sisters);
            const thumb = el.querySelector(".nct-thumb-pan img");
            if (thumb && thumb.getAttribute("src") !== srcs[cur])
                thumb.setAttribute("src", srcs[cur]);
        },
        destroy() {
            io?.disconnect();
            document.removeEventListener("visibilitychange", vis);
            if (raf)
                cancelAnimationFrame(raf);
            raf = 0;
            timers.forEach((t) => window.clearTimeout(t));
            sound.close();
            el.removeEventListener("keydown", onKey);
            el.removeEventListener("pointermove", onMove);
            el.removeEventListener("pointerleave", onLeave);
            el.removeEventListener("click", onClick);
            if (created) {
                host.replaceChildren();
                return;
            }
            // Leave the markup as render wrote it, so a remount (React StrictMode) starts clean.
            if (seq > 0 || playing) {
                host.innerHTML = render(s);
                return;
            }
            el.style.removeProperty("--px");
            el.style.removeProperty("--py");
            el.setAttribute("data-live", "true");
            bar.style.removeProperty("transform");
            if (!bar.getAttribute("style"))
                bar.removeAttribute("style");
        },
    };
}
const css = `
@font-face{font-family:"Hanken Grotesk";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/hanken-grotesk/hanken-grotesk-latin-wght-normal.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:"Hanken Grotesk";font-style:normal;font-weight:100 900;font-display:swap;src:url("/fonts/hanken-grotesk/hanken-grotesk-latin-ext-wght-normal.woff2") format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}

.nct-root {
  --nct-accent: #ffb561;
  --nct-pace: 4.5s;
  --nct-haze: .6;
  --nct-leak: 255, 176, 110;
  --px: 0; --py: 0;
  --nct-out: cubic-bezier(.16, 1, .3, 1);
  --nct-cut: cubic-bezier(.62, 0, .2, 1);
  container-type: inline-size;
  position: relative; isolation: isolate; overflow: hidden;
  width: 100%; height: var(--design-h, 100svh); min-height: 640px;
  background: #0b101c; color: #fff;
  font-family: "Hanken Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif;
  font-size: 16px; line-height: 1.4;
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  -webkit-tap-highlight-color: transparent;
}
.nct-root *, .nct-root *::before, .nct-root *::after { box-sizing: border-box; }
.nct-root button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
.nct-root a { color: inherit; text-decoration: none; }
.nct-root :focus-visible { outline: 2px solid #fff; outline-offset: 3px; border-radius: 999px; }
.nct-root[data-live="false"] *, .nct-root[data-live="false"] *::before { animation-play-state: paused !important; }

/* ---------- the picture ---------- */
.nct-stage { position: absolute; inset: 0; z-index: 0; overflow: hidden; }
.nct-film { position: absolute; inset: 0; opacity: 0; visibility: hidden; z-index: 0; }
.nct-film[data-state="on"] { opacity: 1; visibility: visible; z-index: 2; }
.nct-film[data-state="off"] { opacity: 1; visibility: visible; z-index: 1; }
.nct-par { position: absolute; inset: -4%; transform: translate3d(calc(var(--px) * -28px), calc(var(--py) * -15px), 0); will-change: transform; }
.nct-plate { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: var(--pos); transform-origin: var(--org); user-select: none; }
.nct-forepar { position: absolute; inset: 0; transform: translate3d(calc(var(--px) * -68px), calc(var(--py) * -20px), 0); will-change: transform; }
.nct-fore { position: absolute; left: 59%; bottom: -8%; height: 49%; width: auto; transform-origin: 50% 100%; user-select: none; filter: brightness(.86) saturate(.9); }
/* a slow dolly: the land pushes in, the women in front come nearer a little faster */
.nct-film[data-state="on"] .nct-plate, .nct-film[data-state="off"] .nct-plate { animation: nct-push calc(var(--nct-pace) + 2.8s) linear both; }
.nct-film[data-state="on"] .nct-fore, .nct-film[data-state="off"] .nct-fore { animation: nct-near calc(var(--nct-pace) + 2.8s) linear both; }
@keyframes nct-push { from { transform: scale(1); } to { transform: scale(1.15); } }
@keyframes nct-near { from { transform: translate3d(0, 2%, 0) scale(1); } to { transform: translate3d(-2.5%, 0, 0) scale(1.2); } }

/* the cut: the new film comes in behind a soft edge */
.nct-film[data-wipe="1"], .nct-film[data-wipe="-1"] {
  -webkit-mask-size: 340% 100%; mask-size: 340% 100%; -webkit-mask-repeat: no-repeat; mask-repeat: no-repeat;
}
.nct-film[data-wipe="1"] {
  -webkit-mask-image: linear-gradient(100deg, #000 0 42%, transparent 58% 100%); mask-image: linear-gradient(100deg, #000 0 42%, transparent 58% 100%);
  animation: nct-wipe-a ${CUT}ms var(--nct-cut) both;
}
.nct-film[data-wipe="-1"] {
  -webkit-mask-image: linear-gradient(80deg, transparent 0 42%, #000 58% 100%); mask-image: linear-gradient(80deg, transparent 0 42%, #000 58% 100%);
  animation: nct-wipe-b ${CUT}ms var(--nct-cut) both;
}
@keyframes nct-wipe-a { from { -webkit-mask-position: 100% 0; mask-position: 100% 0; } to { -webkit-mask-position: 0% 0; mask-position: 0% 0; } }
@keyframes nct-wipe-b { from { -webkit-mask-position: 0% 0; mask-position: 0% 0; } to { -webkit-mask-position: 100% 0; mask-position: 100% 0; } }

.nct-leak {
  position: absolute; top: -20%; bottom: -20%; left: 0; width: 70%; z-index: 4; pointer-events: none; mix-blend-mode: screen;
  background:
    linear-gradient(100deg, transparent 8%, rgba(var(--nct-leak), .0) 20%, rgba(var(--nct-leak), .82) 46%, rgba(255, 244, 226, .95) 52%, rgba(255, 120, 150, .5) 62%, transparent 86%);
  filter: blur(18px);
  animation: nct-leak-a ${CUT}ms var(--nct-cut) both;
}
.nct-leak[data-dir="-1"] { animation-name: nct-leak-b; }
@keyframes nct-leak-a { 0% { transform: translate3d(-100%, 0, 0); opacity: 0; } 18% { opacity: 1; } 82% { opacity: 1; } 100% { transform: translate3d(150%, 0, 0); opacity: 0; } }
@keyframes nct-leak-b { 0% { transform: translate3d(150%, 0, 0) scaleX(-1); opacity: 0; } 18% { opacity: 1; } 82% { opacity: 1; } 100% { transform: translate3d(-100%, 0, 0) scaleX(-1); opacity: 0; } }

/* haze over the horizon, drifting one way for ever */
.nct-haze { position: absolute; inset: 0; z-index: 3; pointer-events: none; opacity: var(--nct-haze); mix-blend-mode: screen; }
.nct-haze i { position: absolute; left: 0; top: 30%; width: 200%; height: 46%; will-change: transform; }
.nct-haze i:nth-child(1) {
  background:
    radial-gradient(22% 42% at 12% 58%, rgba(214, 226, 255, .30), transparent 70%),
    radial-gradient(18% 34% at 37% 44%, rgba(255, 226, 214, .22), transparent 70%),
    radial-gradient(22% 42% at 62% 58%, rgba(214, 226, 255, .30), transparent 70%),
    radial-gradient(18% 34% at 87% 44%, rgba(255, 226, 214, .22), transparent 70%);
  animation: nct-drift 26s linear infinite;
}
.nct-haze i:nth-child(2) {
  top: 44%; height: 38%;
  background:
    radial-gradient(16% 50% at 24% 50%, rgba(232, 238, 255, .26), transparent 72%),
    radial-gradient(12% 36% at 45% 62%, rgba(255, 236, 226, .2), transparent 72%),
    radial-gradient(16% 50% at 74% 50%, rgba(232, 238, 255, .26), transparent 72%),
    radial-gradient(12% 36% at 95% 62%, rgba(255, 236, 226, .2), transparent 72%);
  animation: nct-drift 17s linear infinite reverse;
}
@keyframes nct-drift { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-50%, 0, 0); } }

/* a few birds cross, high up */
.nct-birds { position: absolute; left: 0; right: 0; top: 17%; height: 60px; z-index: 3; pointer-events: none; }
.nct-flock { position: absolute; left: 0; top: 0; width: 180px; height: 50px; animation: nct-cross 13s linear infinite; }
.nct-flock svg { position: absolute; height: auto; overflow: visible; fill: none; stroke: rgba(16, 20, 34, .78); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; animation: nct-flap .62s ease-in-out infinite alternate; transform-origin: 50% 80%; }
@keyframes nct-cross { from { transform: translate3d(-200px, 26px, 0); } to { transform: translate3d(calc(100cqi + 60px), -34px, 0); } }
@keyframes nct-flap { from { transform: scaleY(1); } to { transform: scaleY(.25); } }

/* dust in the last light */
.nct-motes { position: absolute; inset: 0; z-index: 3; pointer-events: none; transform: translate3d(calc(var(--px) * -30px), calc(var(--py) * -12px), 0); }
.nct-motes i { position: absolute; border-radius: 50%; background: radial-gradient(closest-side, rgba(255, 236, 206, .95), rgba(255, 236, 206, 0)); animation: nct-mote 11s linear infinite; opacity: 0; }
@keyframes nct-mote { 0% { transform: translate3d(0, 0, 0); opacity: 0; } 12% { opacity: .85; } 80% { opacity: .6; } 100% { transform: translate3d(70px, -150px, 0); opacity: 0; } }

.nct-shade {
  position: absolute; inset: 0; z-index: 5; pointer-events: none;
  background:
    linear-gradient(180deg, rgba(7, 11, 22, .52) 0%, rgba(7, 11, 22, .16) 12%, transparent 26%),
    radial-gradient(86% 96% at 0% 100%, rgba(6, 9, 18, .82) 0%, rgba(6, 9, 18, .52) 34%, transparent 68%),
    linear-gradient(0deg, rgba(6, 9, 18, .5) 0%, transparent 24%);
}
.nct-grain {
  position: absolute; inset: -60px; z-index: 6; pointer-events: none; opacity: .16; mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.1 -.1'/></filter><rect width='220' height='220' filter='url(%23n)'/></svg>");
  animation: nct-grain .5s steps(1) infinite;
}
@keyframes nct-grain { 0% { transform: translate3d(0, 0, 0); } 25% { transform: translate3d(-31px, 17px, 0); } 50% { transform: translate3d(22px, -38px, 0); } 75% { transform: translate3d(-14px, -22px, 0); } }

/* ---------- the nav ---------- */
.nct-nav { position: absolute; z-index: 8; left: 0; right: 0; top: 0; height: 92px; padding: 0 clamp(22px, 4.2cqi, 60px); display: flex; align-items: center; justify-content: space-between; transition: opacity .5s ease, transform .6s var(--nct-out); }
.nct-logo { display: inline-flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 500; letter-spacing: .16em; text-transform: uppercase; }
.nct-logo svg { width: 22px; height: 22px; }
.nct-links { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; gap: clamp(20px, 2.6cqi, 38px); font-size: 14.5px; font-weight: 400; }
.nct-links a { position: relative; padding: 8px 0; opacity: .78; transition: opacity .25s ease; white-space: nowrap; }
.nct-links a:hover, .nct-links a[aria-current] { opacity: 1; }
.nct-links a::after { content: ""; position: absolute; left: 50%; bottom: 0; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: var(--nct-accent); transform: scale(0); transition: transform .35s var(--nct-out); }
.nct-links a[aria-current]::after, .nct-links a:hover::after { transform: scale(1); }
.nct-tools { display: flex; align-items: center; gap: 10px; }
.nct-root .nct-search, .nct-root .nct-me {
  height: 44px; border-radius: 999px; background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .24);
  -webkit-backdrop-filter: blur(14px) saturate(1.2); backdrop-filter: blur(14px) saturate(1.2);
  display: inline-flex; align-items: center; justify-content: center; gap: 9px; transition: background .25s ease, transform .35s var(--nct-out);
}
.nct-root .nct-search { padding: 0 18px 0 20px; font-size: 14.5px; }
.nct-root .nct-me { width: 44px; }
.nct-root .nct-search:hover, .nct-root .nct-me:hover { background: rgba(255, 255, 255, .2); }
.nct-root .nct-search:active, .nct-root .nct-me:active { transform: scale(.96); }
.nct-tools svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }

/* ---------- the film's words ---------- */
.nct-copy { position: absolute; z-index: 8; left: clamp(22px, 4.2cqi, 60px); right: clamp(22px, 4.2cqi, 60px); bottom: clamp(30px, 5.6cqi, 64px); transition: opacity .5s ease, transform .6s var(--nct-out); }

.nct-root .nct-thumb {
  position: relative; display: block; width: 196px; height: 124px; border-radius: 16px; overflow: hidden; isolation: isolate;
  background: #121826; box-shadow: 0 0 0 1px rgba(255, 255, 255, .28), 0 18px 40px -18px rgba(0, 0, 0, .7);
  transition: transform .5s var(--nct-out), box-shadow .3s ease;
}
.nct-copy[data-roll="true"] .nct-thumb { animation: nct-rise .7s var(--nct-out) .2s both; }
.nct-root .nct-thumb:hover { transform: scale(1.045); box-shadow: 0 0 0 1px rgba(255, 255, 255, .5), 0 22px 44px -18px rgba(0, 0, 0, .8); }
.nct-root .nct-thumb:focus-visible { border-radius: 16px; }
.nct-thumb-pan { position: absolute; inset: 0; animation: nct-pan 7s ease-in-out infinite alternate; }
.nct-thumb-pan img { position: absolute; width: 420%; max-width: none; height: auto; user-select: none; }
.nct-thumb:hover .nct-thumb-pan img, .nct-thumb:focus-visible .nct-thumb-pan img { animation: nct-pan2 2.6s ease-in-out infinite alternate; }
@keyframes nct-pan { from { transform: translate3d(-9%, -3%, 0) scale(1.04); } to { transform: translate3d(9%, 4%, 0) scale(1.16); } }
@keyframes nct-pan2 { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(-3.5%, -1.5%, 0); } }
.nct-thumb::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8, 12, 22, .05), rgba(8, 12, 22, .42)); }
.nct-ring { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; z-index: 1; }
.nct-ring svg { width: 100%; height: 100%; overflow: visible; }
.nct-ring-bg { fill: rgba(10, 14, 24, .34); stroke: rgba(255, 255, 255, .78); stroke-width: 1.4; }
.nct-ring-go { fill: none; stroke: var(--nct-accent); stroke-width: 2.2; stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 100; transform: rotate(-90deg); transform-origin: 22px 22px; }
.nct-thumb:hover .nct-ring-go, .nct-thumb:focus-visible .nct-ring-go { animation: nct-ring 2.6s linear infinite; }
@keyframes nct-ring { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
.nct-ring-play { fill: #fff; }
.nct-thumb-tag { position: absolute; left: 12px; bottom: 9px; z-index: 1; font-size: 11px; font-weight: 500; letter-spacing: .14em; text-transform: uppercase; opacity: .9; }

.nct-meta { list-style: none; margin: 26px 0 0; padding: 0; display: flex; align-items: center; gap: 26px; font-size: 15px; font-weight: 400; color: rgba(255, 255, 255, .86); font-variant-numeric: tabular-nums; }
.nct-meta li { display: inline-flex; align-items: center; gap: 9px; white-space: nowrap; }
.nct-meta svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.nct-num { color: #fff; }
.nct-date { display: inline-block; }
.nct-copy[data-roll="true"] .nct-date { animation: nct-rise .6s var(--nct-out) .25s both; }

.nct-title { position: relative; max-width: min(64cqi, 880px); margin: 14px 0 0; font-size: clamp(40px, 4.850cqi, 72px); line-height: 1.08; font-weight: 300; letter-spacing: -.028em; }
.nct-tl { display: block; }
.nct-out { position: absolute; left: 0; bottom: 0; right: 0; }
.nct-w { display: inline-block; overflow: hidden; vertical-align: bottom; padding-bottom: .16em; margin-bottom: -.16em; white-space: pre; }
.nct-c { display: inline-block; will-change: transform; }
.nct-title[data-roll="true"] .nct-in .nct-c { animation: nct-in .72s var(--nct-out) both; animation-delay: calc(300ms + var(--i) * 20ms); }
.nct-out .nct-c { animation: nct-out .46s cubic-bezier(.6, 0, .8, .3) both; animation-delay: calc(var(--i) * 14ms); }
@keyframes nct-in { from { transform: translate3d(0, 112%, 0); } to { transform: translate3d(0, 0, 0); } }
@keyframes nct-out { from { transform: translate3d(0, 0, 0); } to { transform: translate3d(0, -112%, 0); } }

.nct-prog { margin-top: 18px; display: flex; align-items: center; gap: 14px; font-size: 12.5px; letter-spacing: .08em; color: rgba(255, 255, 255, .62); font-variant-numeric: tabular-nums; }
.nct-track { position: relative; display: block; width: 240px; height: 2px; border-radius: 2px; background: rgba(255, 255, 255, .26); overflow: hidden; }
.nct-fill { position: absolute; inset: 0; background: var(--nct-accent); transform: scaleX(0); transform-origin: 0 50%; box-shadow: 0 0 10px var(--nct-accent); will-change: transform; }
.nct-count b { display: inline-block; font-weight: 500; color: #fff; }
.nct-copy[data-roll="true"] .nct-count b { animation: nct-rise .5s var(--nct-out) .3s both; }

.nct-line { margin: 16px 0 0; font-size: clamp(15.5px, 1.320cqi, 19px); line-height: 1.45; font-weight: 400; color: rgba(255, 255, 255, .84); max-width: 34em; text-wrap: pretty; }
.nct-line[data-roll="true"] { animation: nct-rise .8s var(--nct-out) .34s both; }
@keyframes nct-rise { from { opacity: 0; transform: translate3d(0, 12px, 0); } to { opacity: 1; transform: translate3d(0, 0, 0); } }

.nct-acts { margin-top: 28px; display: flex; gap: 12px; }
.nct-root .nct-play, .nct-root .nct-more { height: 50px; border-radius: 999px; font-size: 15.5px; font-weight: 500; display: inline-flex; align-items: center; gap: 11px; white-space: nowrap; transition: transform .35s var(--nct-out), background .25s ease, box-shadow .3s ease; }
.nct-root .nct-play { padding: 0 24px 0 9px; background: #fff; color: #0c1120; box-shadow: 0 10px 30px -12px rgba(0, 0, 0, .6); }
.nct-root .nct-play:hover { transform: translateY(-2px); box-shadow: 0 16px 34px -12px rgba(0, 0, 0, .7); }
.nct-play-dot { width: 32px; height: 32px; border-radius: 50%; background: #0c1120; display: grid; place-items: center; transition: background .25s ease; }
.nct-play:hover .nct-play-dot { background: var(--nct-accent); }
.nct-play-dot svg { width: 12px; height: 12px; fill: #fff; transition: fill .25s ease; }
.nct-play:hover .nct-play-dot svg { fill: #0c1120; }
.nct-root .nct-more { padding: 0 24px; border: 1px solid rgba(255, 255, 255, .5); background: rgba(255, 255, 255, .06); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
.nct-root .nct-more:hover { background: rgba(255, 255, 255, .16); }
.nct-root .nct-play:active, .nct-root .nct-more:active { transform: scale(.97); }

/* ---------- previous / next ---------- */
.nct-steps { position: absolute; right: 0; bottom: 0; display: flex; gap: 12px; }
.nct-root .nct-steps button { height: 50px; padding: 0 22px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, .5); background: rgba(255, 255, 255, .06); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); font-size: 15px; font-weight: 400; display: inline-flex; align-items: center; gap: 10px; transition: background .25s ease, transform .35s var(--nct-out); }
.nct-root .nct-steps button:hover { background: rgba(255, 255, 255, .18); }
.nct-root .nct-steps button:active { transform: scale(.95); }
.nct-steps svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; transition: transform .35s var(--nct-out); }
.nct-steps button:first-child:hover svg { transform: translateX(-3px); }
.nct-steps button:last-child:hover svg { transform: translateX(3px); }

/* ---------- "Play film": the cinema bars come in, the page steps back ---------- */
.nct-bars { position: absolute; inset: 0; z-index: 9; pointer-events: none; }
.nct-bars i { position: absolute; left: 0; right: 0; height: 12.5%; background: #000; transition: transform .7s var(--nct-cut); }
.nct-bars i:nth-child(1) { top: 0; transform: translate3d(0, -101%, 0); }
.nct-bars i:nth-child(2) { bottom: 0; transform: translate3d(0, 101%, 0); }
.nct-bars span { position: absolute; left: 0; right: 0; bottom: 4.2%; text-align: center; font-size: 13px; letter-spacing: .16em; text-transform: uppercase; color: rgba(255, 255, 255, .62); opacity: 0; transition: opacity .4s ease; }
.nct-bars b { font-weight: 500; color: #fff; }
.nct-root[data-playing="true"] .nct-bars i { transform: translate3d(0, 0, 0); }
.nct-root[data-playing="true"] .nct-bars span { opacity: 1; transition-delay: .35s; }
.nct-root[data-playing="true"] .nct-copy { opacity: 0; transform: translate3d(0, 14px, 0); pointer-events: none; }
.nct-root[data-playing="true"] .nct-nav { opacity: 0; transform: translate3d(0, -14px, 0); pointer-events: none; }

.nct-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* ---------- narrower ---------- */
@container (max-width: 1080px) {
  .nct-links { display: none; }
  .nct-title { max-width: 72cqi; }
}
@container (max-width: 820px) {
  .nct-steps span { display: none; }
  .nct-root .nct-steps button { width: 50px; padding: 0; justify-content: center; }
}

/* ---------- the phone: the picture fills the screen, the words sit at the bottom ---------- */
@container (max-width: 640px) {
  .nct-plate { object-position: var(--pos-s); }
  .nct-forepar { display: none; }
  .nct-par { inset: -4% -4% 19% -4%; }
  .nct-shade {
    background:
      linear-gradient(180deg, rgba(7, 11, 22, .56) 0%, rgba(7, 11, 22, .14) 13%, transparent 26%),
      linear-gradient(0deg, #0b101c 0%, #0b101c 19%, rgba(11, 16, 28, .86) 30%, rgba(11, 16, 28, .34) 47%, transparent 60%);
  }
  .nct-nav { height: 76px; padding: 0 20px; }
  .nct-logo { font-size: 14px; }
  .nct-root .nct-search { width: 44px; padding: 0; }
  .nct-search span { display: none; }
  .nct-copy { left: 20px; right: 20px; bottom: 30px; }
  .nct-title { max-width: none; }
  .nct-root .nct-thumb { width: 132px; height: 84px; border-radius: 13px; }
  .nct-ring { width: 36px; height: 36px; margin: -18px 0 0 -18px; }
  .nct-thumb-tag { font-size: 10px; left: 10px; bottom: 7px; }
  .nct-meta { margin-top: 18px; gap: 16px; font-size: 13.5px; }
  .nct-meta svg { width: 17px; height: 17px; }
  .nct-meta li { gap: 7px; }
  .nct-title { font-size: 38px; margin-top: 10px; letter-spacing: -.024em; }
  .nct-prog { margin-top: 14px; }
  .nct-track { width: auto; flex: 1; }
  .nct-line { font-size: 15.5px; margin-top: 12px; }
  .nct-acts { margin-top: 20px; gap: 10px; }
  .nct-root .nct-play { flex: 1; justify-content: center; padding: 0 20px 0 9px; }
  .nct-root .nct-more { padding: 0 18px; }
  .nct-steps { bottom: auto; top: 19px; gap: 10px; }
  .nct-root .nct-steps button { width: 46px; height: 46px; }
}

@media (prefers-reduced-motion: reduce) {
  .nct-root *, .nct-root *::before, .nct-root *::after { animation: none !important; transition-duration: 1ms !important; }
  .nct-film[data-wipe] { -webkit-mask-image: none !important; mask-image: none !important; }
  .nct-leak, .nct-out, .nct-birds { display: none; }
  .nct-motes i { opacity: .5; }
  .nct-fill { transform: scaleX(.38) !important; }
  .nct-par, .nct-forepar, .nct-motes { transform: none; }
}
`;
