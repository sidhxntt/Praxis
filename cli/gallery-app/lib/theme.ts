/**
 * Light or dark follows the system until the toggle says otherwise. The choice
 * is a cookie, because the port (and with it localStorage) changes each run;
 * the dashboard and the gallery share it.
 */
const COOKIE = "praxis_theme";

/** Runs before the first paint, so it is a string in the page and needs nothing else. */
export const THEME_SCRIPT = `(function(){var m=/(?:^|; )${COOKIE}=(light|dark)/.exec(document.cookie),q=matchMedia("(prefers-color-scheme: dark)"),c=document.documentElement.classList;c.toggle("dark",m?m[1]==="dark":q.matches);q.addEventListener("change",function(){if(!/(?:^|; )${COOKIE}=(light|dark)/.test(document.cookie))c.toggle("dark",q.matches)})})();`;

export function toggleTheme(): void {
  const { classList } = document.documentElement;
  const next = classList.contains("dark") ? "light" : "dark";
  const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  classList.toggle("dark", next === "dark");
  // Back on the system's own choice: follow it again.
  document.cookie = next === system
    ? `${COOKIE}=; Path=/; Max-Age=0; SameSite=Strict`
    : `${COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Strict`;
}
