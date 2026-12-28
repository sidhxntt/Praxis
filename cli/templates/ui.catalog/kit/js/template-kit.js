/**
 * What every Praxis landing-page template needs to run inside a component.
 *
 * A template's page (markup, CSS, film, sections) is <id>-core.ts beside this
 * file. This module holds only what must be exactly right for the page to
 * share a site with other code: opening the page on its markup, undoing
 * everything on destroy, keeping the site's own CSS out, and swapping a still
 * for its sharp version when that file is there.
 *
 *   const stage = openStage(host, "omni", () => render(props));
 *   if (!stage.alive) return …;            // a test DOM: the markup is the page
 *   stage.on(window, "scroll", wake, { passive: true });
 *   stage.frame(tick);
 *   stage.destroy();                       // listeners, frames, timers, loads and every DOM change
 *
 * destroy puts back a copy of the root taken before the page ran, so classes,
 * inline styles, texts and canvases never have to be undone one by one. What a
 * page does outside its root goes through the stage, which cancels it.
 */
/** Text for HTML content or a quoted attribute. */
export function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}
/**
 * The first rules of a template's stylesheet. Tailwind's preflight, and a
 * site's own element styles, would restyle links, headings, lists and form
 * controls inside the template; these give them back to the browser's defaults,
 * which the template's CSS was written against, and nothing is inherited from
 * the site around it. An <img> sized only by its
 * width and height attributes needs a CSS height: preflight's "height: auto"
 * cannot be undone from here.
 */
export function resetCss(id) {
    const root = `[data-template="${id}"]`;
    return `${root} { all: initial; display: block; box-sizing: border-box; position: relative; isolation: isolate; }
${root} :where(a) { color: revert; text-decoration: revert; }
${root} :where(h1, h2, h3, h4, h5, h6) { font: revert; letter-spacing: revert; }
${root} :where(b, strong, small, code, kbd, pre, sub, sup) { font: revert; line-height: revert; }
${root} :where(ul, ol, menu, fieldset, legend, dialog, button, input, select, textarea) { padding: revert; }
${root} :where(ul, ol, menu) { list-style: revert; }
${root} :where(fieldset, button, input, select, textarea, hr, table) { border: revert; }
${root} :where(button, input, select, textarea) { font: revert; letter-spacing: revert; color: revert; background: revert; border-radius: revert; opacity: revert; }
${root} :where(img, video) { max-width: none; }
`;
}
/**
 * Put this first inside the root element. In a page the server rendered it
 * turns motion on (class "fx") before the first paint, so the page never shows
 * its still state and then starts over; markup written by a script skips it,
 * and openStage sets the class. If the page's own script never arrives, motion
 * goes off again and the complete, still page remains.
 */
export const EARLY_MOTION = `<script>(function(r){if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;r.classList.add("fx");setTimeout(function(){if(!r.dataset.ready)r.classList.remove("fx")},8000)})(document.currentScript.parentElement)</script>`;
/** Opens a template on the markup already in `host`, or on `markup()` when `host` has none. */
export function openStage(host, id, markup) {
    const selector = `[data-template="${id}"]`;
    const filled = !host.querySelector(selector);
    if (filled)
        host.innerHTML = markup();
    const root = host.querySelector(selector);
    if (!root)
        throw new Error(`${id}: the markup has no ${selector} element`);
    const pristine = root.cloneNode(true);
    const alive = typeof matchMedia === "function" && typeof requestAnimationFrame === "function";
    const life = new AbortController();
    const frames = new Set();
    const timers = new Set();
    const cleanups = [];
    const gone = () => life.signal.aborted;
    const fx = alive && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.classList.toggle("fx", fx);
    root.dataset["ready"] = "true";
    const stage = {
        root,
        alive,
        fx,
        saveData: navigator.connection?.saveData === true,
        signal: life.signal,
        $(query, within = root) {
            const found = within.querySelector(query);
            if (!found)
                throw new Error(`${id}: the markup has no ${query}`);
            return found;
        },
        $$(query, within = root) {
            return [...within.querySelectorAll(query)];
        },
        on(target, type, listener, options = {}) {
            target.addEventListener(type, listener, { ...options, signal: life.signal });
        },
        frame(callback) {
            if (gone())
                return 0;
            const request = requestAnimationFrame((now) => {
                frames.delete(request);
                callback(now);
            });
            frames.add(request);
            return request;
        },
        cancelFrame(request) {
            frames.delete(request);
            cancelAnimationFrame(request);
        },
        later(callback, milliseconds) {
            if (gone())
                return 0;
            const timer = window.setTimeout(() => {
                timers.delete(timer);
                callback();
            }, milliseconds);
            timers.add(timer);
            return timer;
        },
        idle(callback) {
            if (typeof requestIdleCallback !== "function") {
                stage.later(callback, 200);
                return;
            }
            const request = requestIdleCallback(() => callback(), { timeout: 3000 });
            cleanups.push(() => cancelIdleCallback(request));
        },
        loaded(callback) {
            if (document.readyState === "complete")
                callback();
            else
                stage.on(window, "load", callback, { once: true });
        },
        fontsReady(callback) {
            document.fonts?.ready.then(() => { if (!gone())
                callback(); });
        },
        cleanup(callback) {
            cleanups.push(callback);
        },
        async picture(source) {
            const image = new Image();
            image.src = source;
            const stop = () => { image.src = ""; };
            life.signal.addEventListener("abort", stop, { once: true });
            try {
                await image.decode();
            }
            finally {
                life.signal.removeEventListener("abort", stop);
            }
            if (gone())
                throw new Error("destroyed");
            return image;
        },
        async json(source) {
            try {
                const response = await fetch(source, { signal: life.signal });
                return response.ok ? await response.json() : null;
            }
            catch {
                return null;
            }
        },
        sharpen() {
            const watcher = new IntersectionObserver((entries) => {
                for (const entry of entries) {
                    const image = entry.target;
                    const sharp = image.dataset["sharp"];
                    if (!entry.isIntersecting || !sharp)
                        continue;
                    watcher.unobserve(image);
                    const still = Number(image.dataset["width"]);
                    if (image.clientWidth * devicePixelRatio <= still)
                        continue;
                    stage.picture(sharp).then(() => { image.src = sharp; }, () => { });
                }
            }, { rootMargin: "100% 0px" });
            for (const image of stage.$$("img[data-sharp]"))
                watcher.observe(image);
            cleanups.push(() => watcher.disconnect());
        },
        pageTop(element) {
            return element.getBoundingClientRect().top + scrollY;
        },
        visit(target) {
            history[window.top === window ? "pushState" : "replaceState"](null, "", `#${target}`);
        },
        setText(name, value) {
            for (const slot of stage.$$(`[data-slot="${name}"]`))
                if (slot.textContent !== value)
                    slot.textContent = value;
        },
        emit(name, detail) {
            host.dispatchEvent(new CustomEvent(`${id}:${name}`, { bubbles: true, detail }));
        },
        destroy() {
            if (gone())
                return;
            life.abort();
            for (const request of frames)
                cancelAnimationFrame(request);
            for (const timer of timers)
                clearTimeout(timer);
            for (const callback of cleanups)
                callback();
            if (filled)
                host.replaceChildren();
            else
                root.replaceWith(pristine);
        },
    };
    return stage;
}
