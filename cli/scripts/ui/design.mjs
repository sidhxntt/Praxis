// The design reference that ships with every frontend: DESIGN.md (the open
// DESIGN.md format: YAML tokens in the front matter, prose below), a theme.css
// that carries the same tokens as CSS variables and a Tailwind v4 theme, and
// self-hosted fonts.
//
// Sources:
// - templates/ui.<id>/template.json "design": a template's tokens and rules;
// - templates/ui.<id>/design.md: how its page is built, in prose;
// - its core's Props type and DEFAULTS: the table of props;
// - scripts/ui/starter-design.json: the plain starter's tokens;
// - scripts/ui/fonts.json: which @fontsource package each family comes from.
//
// `node scripts/ui/build-design.mjs` writes every output; `npm run ui:verify`
// fails when one is missing or stale.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { heroTargetsFor } from "./hero-targets.mjs";

const scriptRoot = path.dirname(fileURLToPath(import.meta.url));

export const FONT_BASE = "/fonts";
/**
 * Where the templates' font families are stored, once each, relative to
 * templates/. Several templates share a family, so a template's manifest copies
 * the families it uses from here into the project's public/fonts/ instead of
 * carrying its own copy.
 */
export const FONT_STORE = "ui.catalog/fonts";

/** The command a project runs before dev and build so its film is there. */
export const FETCH_MEDIA = "node scripts/fetch-media.mjs";

/**
 * What of a template's media a project ignores in Git: everything the lock
 * lists except the essentials. A folder without essentials is one line.
 */
export function ignoredMedia(lock) {
  const downloads = lock.files.filter((file) => !file.essential).map((file) => file.path);
  const kept = lock.files.filter((file) => file.essential).map((file) => file.path);
  const lines = new Set(downloads.map((file) => {
    const folder = file.includes("/") ? `${file.split("/")[0]}/` : "";
    return folder && !kept.some((name) => name.startsWith(folder)) ? folder : file;
  }));
  return [...lines].sort().map((entry) => `/public/templates-media/${lock.template}/${entry}`);
}

/** The line of every frontend's .gitignore that the media block goes above. */
const GITIGNORE_ANCHOR = "# Deployment and editor state";

/**
 * A template's manifest: what the catalog shows, its files for each target it
 * ships for with the core and the kit beside the wrapper, its media lock and
 * the script that reads it, then each font family it uses. The framework
 * overlays are the data the CLI reads to know which frameworks a template
 * ships for (uiStyleFrameworks in src/ui/catalog.ts).
 */
export function heroManifest(template, { fonts, registry, frameworks, lock }) {
  const slugs = [...new Set(fonts.map((font) => registry[font.family].slug))];
  const { id, name, description, traits, theme } = template;
  return {
    id: `ui.${id}`,
    template: { name, description, traits, theme },
    overlays: [
      { scope: "frontend", source: "files/shared", replace: true },
      { scope: "frontend", source: "media.lock.json" },
      { scope: "frontend", source: "../ui.catalog/media" },
      ...heroTargetsFor(frameworks).flatMap((target) => {
        const selector = { framework: target.framework, language: target.language };
        const language = target.language === "typescript" ? "ts" : "js";
        return [
          { scope: "frontend", source: `files/${target.dir}`, ...selector, replace: true },
          { scope: "frontend", source: `files/core-${language}`, target: target.components, ...selector },
          { scope: "frontend", source: `../ui.catalog/kit/${language}`, target: target.components, ...selector },
        ];
      }),
      ...slugs.map((slug) => ({
        scope: "frontend",
        source: `../${FONT_STORE}/${slug}`,
        target: `public${FONT_BASE}/${slug}`,
      })),
    ],
    patches: [{
      scope: "frontend",
      file: ".gitignore",
      find: GITIGNORE_ANCHOR,
      replace: `# Landing page media, downloaded by scripts/fetch-media.mjs (media.lock.json)\n${ignoredMedia(lock).join("\n")}\n\n${GITIGNORE_ANCHOR}`,
    }],
    packages: [
      { scope: "frontend", scripts: { media: FETCH_MEDIA }, scriptPrefixes: { dev: FETCH_MEDIA, build: FETCH_MEDIA } },
      // Angular's own name for its development server.
      { scope: "frontend", framework: "angular", scriptPrefixes: { start: FETCH_MEDIA } },
    ],
  };
}
const PHONE = 390;
const DESKTOP = 1440;

/* ------------------------------------------------------------------ fonts */

export async function loadFontRegistry() {
  return JSON.parse(await readFile(path.join(scriptRoot, "fonts.json"), "utf8"));
}

/** The families a template self-hosts, each with the styles it needs. */
export function templateFonts(template, registry) {
  const fonts = template.design?.fonts?.families ?? [];
  return fonts.map((font) => {
    const item = typeof font === "string" ? { family: font } : font;
    if (!registry[item.family]) throw new Error(`${template.id}: font "${item.family}" is not in scripts/ui/fonts.json`);
    return item;
  });
}

function selectedFaces(font, entry) {
  return entry.faces.filter((face) => !font.styles || font.styles.includes(face.style));
}

export function fontFiles(font, entry) {
  return selectedFaces(font, entry).flatMap((face) =>
    Object.keys(entry.subsets).map((subset) => `${entry.slug}-${subset}-${face.file}.woff2`));
}

/**
 * One single-line @font-face rule per face and subset, like Google Fonts serves
 * them: latin last. Both ranges hold the space and the last rule wins, so any
 * other order takes every space from the latin-ext file, which costs a
 * download and breaks the kerning around it.
 */
export function fontFaceRules(fonts, registry, base = FONT_BASE) {
  return fonts.flatMap((font) => {
    const entry = registry[font.family];
    return selectedFaces(font, entry).flatMap((face) => latinLast(entry.subsets).map(([subset, range]) => [
      `@font-face{font-family:"${font.family}"`,
      `font-style:${face.style}`,
      `font-weight:${face.weight}`,
      ...(face.stretch ? [`font-stretch:${face.stretch}`] : []),
      "font-display:swap",
      `src:url("${base}/${entry.slug}/${entry.slug}-${subset}-${face.file}.woff2") format("woff2")`,
      `unicode-range:${range}}`,
    ].join(";")));
  });
}

function latinLast(subsets) {
  return Object.entries(subsets).sort(([a], [b]) => Number(a === "latin") - Number(b === "latin"));
}

export function licenceText(family, entry, packageLicence) {
  const body = packageLicence.trim() || `${entry.attribution}\n\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.\nhttps://openfontlicense.org`;
  return `${family}\nSelf-hosted from ${entry.package}@${entry.version} (Fontsource), the font as published on Google Fonts.\nLicence: ${entry.license}. The fonts may be used, bundled and redistributed with any software,\nincluding commercial software; they may not be sold on their own.\n\n${body}\n`;
}

/* ------------------------------------------------------------------ tokens */

const COLOR_ORDER = [
  "background", "foreground", "primary", "primary-foreground", "secondary", "secondary-foreground",
  "muted", "muted-foreground", "card", "card-foreground", "border", "ring",
];

const COLOR_ROLES = {
  background: "Page background for every page after the landing page.",
  foreground: "Body text and headings on the background.",
  primary: "The one action colour: primary buttons, the selected state, key highlights.",
  "primary-foreground": "Text and icons on primary.",
  secondary: "Secondary buttons and solid chips.",
  "secondary-foreground": "Text and icons on secondary.",
  muted: "Alternate section background, quiet panels and inputs.",
  "muted-foreground": "Captions, metadata and secondary text on the background.",
  card: "Raised surfaces: cards, popovers, dialogs.",
  "card-foreground": "Text on card.",
  border: "Hairlines, dividers and input borders.",
  ring: "Keyboard focus ring.",
};

const DEFAULT_SPACING = { xs: 4, sm: 8, md: 16, lg: 24, xl: 40, "2xl": 64 };

function px(value) {
  return `${round(value)}px`;
}

function round(value, digits = 3) {
  return Number(value.toFixed(digits));
}

function sizes(value) {
  return Array.isArray(value) ? { phone: value[0], desktop: value[1] } : { phone: value, desktop: value };
}

/** A fluid size: phone size at 390px wide, desktop size at 1440px, linear between. */
export function fluid(value) {
  const { phone, desktop } = sizes(value);
  if (phone === desktop) return px(desktop);
  const slope = (desktop - phone) / (DESKTOP - PHONE);
  const intercept = phone - slope * PHONE;
  const vw = `${round(slope * 100)}vw`;
  const middle = intercept >= 0 ? `${px(intercept)} + ${vw}` : `${vw} - ${px(-intercept)}`;
  return `clamp(${px(Math.min(phone, desktop))}, ${middle}, ${px(Math.max(phone, desktop))})`;
}

function fontStack(design, role) {
  const font = design.fonts.roles[role] ?? design.fonts.roles.body;
  return font.family ? `"${font.family}", ${font.fallback}` : font.fallback;
}

function fontName(design, role) {
  const font = design.fonts.roles[role] ?? design.fonts.roles.body;
  return font.family ?? font.fallback.split(",")[0].trim();
}

function orderedColors(colors) {
  const names = [...COLOR_ORDER.filter((name) => name in colors), ...Object.keys(colors).filter((name) => !COLOR_ORDER.includes(name))];
  return names.map((name) => [name, colors[name]]);
}

function spacing(design) {
  const value = { ...DEFAULT_SPACING, ...(design.spacing?.scale ?? {}) };
  return {
    scale: value,
    gutter: design.spacing?.gutter ?? [20, 44],
    section: design.spacing?.section ?? [64, 120],
    content: design.spacing?.content ?? 1200,
  };
}

/** The YAML token tree for the DESIGN.md front matter. */
export function tokenTree(template, design) {
  const typography = {};
  const phone = {};
  for (const [name, level] of Object.entries(design.typography)) {
    const { phone: small, desktop } = sizes(level.size);
    const token = {
      fontFamily: fontName(design, level.font),
      fontSize: px(desktop),
      fontWeight: level.weight,
      lineHeight: level.lineHeight,
      ...(level.letterSpacing ? { letterSpacing: level.letterSpacing } : {}),
      ...(level.variation ? { fontVariation: level.variation } : {}),
    };
    typography[name] = token;
    if (small !== desktop) phone[name] = { ...token, fontSize: px(small) };
  }
  if (Object.keys(phone).length) typography.phone = phone;
  const space = spacing(design);
  const gutter = sizes(space.gutter);
  const section = sizes(space.section);
  const motion = {};
  for (const [name, item] of Object.entries(design.motion)) {
    motion[name] = { duration: `${item.duration}ms`, delay: `${item.delay ?? 0}ms`, timingFunction: item.easing };
  }
  const pad = design.components?.buttonPadding ?? "12px";
  return {
    version: "alpha",
    name: template.name,
    description: template.description,
    colors: Object.fromEntries(orderedColors(design.colors)),
    typography,
    rounded: Object.fromEntries(Object.entries(design.rounded).map(([name, value]) => [name, px(value)])),
    spacing: {
      ...Object.fromEntries(Object.entries(space.scale).map(([name, value]) => [name, px(value)])),
      gutter: px(gutter.desktop),
      section: px(section.desktop),
      "content-max": px(space.content),
      phone: { gutter: px(gutter.phone), section: px(section.phone) },
    },
    motion,
    components: {
      "button-primary": { backgroundColor: "{colors.primary}", textColor: "{colors.primary-foreground}", typography: "{typography.label-md}", rounded: "{rounded.control}", padding: pad, height: "44px" },
      "button-secondary": { backgroundColor: "{colors.secondary}", textColor: "{colors.secondary-foreground}", typography: "{typography.label-md}", rounded: "{rounded.control}", padding: pad, height: "44px" },
      "button-outline": { backgroundColor: "{colors.background}", textColor: "{colors.foreground}", typography: "{typography.label-md}", rounded: "{rounded.control}", padding: pad, height: "44px" },
      card: { backgroundColor: "{colors.card}", textColor: "{colors.card-foreground}", rounded: "{rounded.surface}", padding: "24px" },
      "section-muted": { backgroundColor: "{colors.muted}", textColor: "{colors.foreground}" },
      caption: { backgroundColor: "{colors.background}", textColor: "{colors.muted-foreground}", typography: "{typography.label-sm}" },
      input: { backgroundColor: "{colors.background}", textColor: "{colors.foreground}", typography: "{typography.body-md}", rounded: "{rounded.control}", height: "44px" },
      divider: { backgroundColor: "{colors.border}", height: "1px" },
      "focus-ring": { backgroundColor: "{colors.ring}", width: "2px" },
    },
  };
}

export function toYaml(value, indent = 0) {
  const pad = " ".repeat(indent);
  return Object.entries(value).map(([key, item]) => {
    const name = /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
    if (item && typeof item === "object") return `${pad}${name}:\n${toYaml(item, indent + 2)}`;
    return `${pad}${name}: ${typeof item === "number" ? item : JSON.stringify(item)}`;
  }).join("\n");
}

/* ------------------------------------------------------------------ theme.css */

export function themeCss({ title, design, registry, fonts = [] }) {
  const lines = [];
  lines.push(`/* ${title} design tokens, generated by Praxis from the tokens in DESIGN.md.`);
  lines.push("   Colours, type, radii, spacing and motion for every page of the site, as CSS");
  lines.push("   variables and a Tailwind v4 theme. Change a value here and in DESIGN.md together. */");
  lines.push("");
  const faces = fontFaceRules(fonts, registry);
  if (faces.length) {
    lines.push(`/* Self-hosted fonts in public${FONT_BASE}/ (SIL Open Font License; see each LICENSE.txt). */`);
    lines.push(...faces, "");
  }
  lines.push(":root {");
  for (const [name, value] of orderedColors(design.colors)) lines.push(`  --${name}: ${value};`);
  for (const [name, item] of Object.entries(design.motion)) lines.push(`  --duration-${name}: ${item.duration}ms;`);
  lines.push("}", "");
  lines.push("@theme inline {");
  for (const [name] of orderedColors(design.colors)) lines.push(`  --color-${name}: var(--${name});`);
  lines.push("}", "");
  const space = spacing(design);
  lines.push("@theme static {");
  lines.push(`  --font-sans: ${fontStack(design, "body")};`);
  lines.push(`  --font-display: ${fontStack(design, "display")};`);
  lines.push(`  --font-mono: ${fontStack(design, "mono")};`);
  for (const [name, level] of Object.entries(design.typography)) {
    lines.push(`  --text-${name}: ${fluid(level.size)};`);
    lines.push(`  --text-${name}--line-height: ${level.lineHeight};`);
    if (level.letterSpacing) lines.push(`  --text-${name}--letter-spacing: ${level.letterSpacing};`);
    lines.push(`  --text-${name}--font-weight: ${level.weight};`);
  }
  for (const [name, value] of Object.entries(design.rounded)) lines.push(`  --radius-${name}: ${px(value)};`);
  lines.push(`  --spacing-gutter: ${fluid(space.gutter)};`);
  lines.push(`  --spacing-section: ${fluid(space.section)};`);
  lines.push(`  --container-content: ${px(space.content)};`);
  for (const [name, item] of Object.entries(design.motion)) lines.push(`  --ease-${name}: ${item.easing};`);
  const entrance = design.motion.entrance ? "entrance" : Object.keys(design.motion).at(-1);
  lines.push(`  --animate-entrance: praxis-rise var(--duration-${entrance}) var(--ease-${entrance}) both;`);
  lines.push("  @keyframes praxis-rise {");
  lines.push("    from { opacity: 0; transform: translateY(0.4em); }");
  lines.push("  }");
  lines.push("}", "");
  for (const [name, level] of Object.entries(design.typography)) {
    lines.push(`@utility type-${name} {`);
    lines.push(`  font-family: var(--font-${level.font === "body" ? "sans" : level.font});`);
    lines.push(`  font-size: var(--text-${name});`);
    lines.push(`  line-height: var(--text-${name}--line-height);`);
    if (level.letterSpacing) lines.push(`  letter-spacing: var(--text-${name}--letter-spacing);`);
    lines.push(`  font-weight: var(--text-${name}--font-weight);`);
    if (level.variation) lines.push(`  font-variation-settings: ${level.variation};`);
    if (level.transform) lines.push(`  text-transform: ${level.transform};`);
    lines.push("}", "");
  }
  lines.push("@media (prefers-reduced-motion: reduce) {");
  lines.push("  .animate-entrance { animation: none; }");
  lines.push("}");
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ props */

/** Reads a core's props: types and descriptions (the comment on each) from
 * `export type Props`, defaults from `export const DEFAULTS`. */
export function parseProps(source, fileName = "core.ts") {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const props = [];
  const defaults = new Map();
  for (const statement of file.statements) {
    if (ts.isTypeAliasDeclaration(statement) && statement.name.text === "Props" && ts.isTypeLiteralNode(statement.type)) {
      for (const member of statement.type.members) {
        if (!ts.isPropertySignature(member) || !member.name) continue;
        const comment = ts.getJSDocCommentsAndTags(member).map((item) => ts.getTextOfJSDocComment(item.comment) ?? "").join(" ");
        props.push({ name: member.name.getText(file), type: member.type ? compact(member.type.getText(file)) : "unknown", description: compact(comment) });
      }
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.name.getText(file) !== "DEFAULTS") continue;
        let value = declaration.initializer;
        while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) value = value.expression;
        if (!value || !ts.isObjectLiteralExpression(value)) continue;
        for (const item of value.properties) if (ts.isPropertyAssignment(item)) defaults.set(item.name.getText(file), compact(item.initializer.getText(file)));
      }
    }
  }
  return props.map(({ name, type, description }) => ({ name, type, default: defaults.get(name), description }));
}

function compact(text) {
  return text.replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------------------------ DESIGN.md */

function code(text) {
  return text.includes("`") ? `\`\` ${text} \`\`` : `\`${text}\``;
}

function utilityFor(name) {
  if (name === "border") return "border-border";
  if (name === "ring") return "ring-ring";
  if (name === "foreground" || name.endsWith("-foreground")) return `text-${name}`;
  return `bg-${name}`;
}

function table(head, rows) {
  const escape = (cell) => String(cell ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(escape).join(" | ")} |`),
  ].join("\n");
}

function demote(prose) {
  return prose.replace(/^(#{1,5}) /gm, (_, hashes) => `${hashes}# `);
}

function familyList(design, registry) {
  const roles = Object.entries(design.fonts.roles).map(([role, font]) => {
    const label = `- **${role[0].toUpperCase()}${role.slice(1)}** (\`font-${role === "body" ? "sans" : role}\`):`;
    if (!font.family) return `${label} the system ${role === "mono" ? "monospace" : "UI typeface"}, \`${font.fallback}\`. Nothing to download.`;
    return `${label} ${font.family}, self-hosted in \`public${FONT_BASE}/${registry[font.family].slug}/\` (${registry[font.family].license}). Fallback: \`${font.fallback}\`.`;
  });
  const extra = (design.fonts.families ?? [])
    .map((font) => (typeof font === "string" ? font : font.family))
    .filter((family) => !Object.values(design.fonts.roles).some((role) => role.family === family));
  if (extra.length) {
    roles.push(`- **Used inside the landing page only:** ${extra.map((family) => `${family} (\`public${FONT_BASE}/${registry[family].slug}/\`)`).join(", ")}. Reuse them only the way it does.`);
  }
  return roles.join("\n");
}

export function designMarkdown({ template, design, registry, prose = "", props = [], paths }) {
  const tokens = tokenTree(template, design);
  const isHero = Boolean(paths.component);
  const space = spacing(design);
  const title = prose.match(/^# (.+)$/m)?.[1] ?? `${template.name} design system`;
  const body = prose.replace(/^# .+\n+/, "");
  const intro = isHero ? body.split(/\n\n/)[0].trim() : design.overview;
  const rest = isHero ? body.slice(body.indexOf(intro) + intro.length).trim() : "";
  const out = [];
  out.push("---", toYaml(tokens), "---", "");
  out.push(`# ${title}`, "");
  out.push(isHero
    ? `> The design system of the ${template.name} landing page, carried to every page of the site. The YAML front matter is the normative token set in the open DESIGN.md format (\`version: alpha\`); ${paths.theme} holds the same tokens as CSS variables and a Tailwind v4 theme, imported by ${paths.globals}. Change a token in both places.`
    : `> The design system of this starter. The YAML front matter is the normative token set in the open DESIGN.md format (\`version: alpha\`); ${paths.theme} holds the same tokens as CSS variables and a Tailwind v4 theme, imported by ${paths.globals}. Change a token in both places. No landing-page template was selected, so there is no page reference here: this file is the whole specification.`);
  out.push("");

  out.push("## Overview", "", intro, "");
  if (paths.framework) {
    out.push(`- Framework: \`${paths.framework}\``);
    out.push("- Styling: Tailwind CSS with shadcn/ui-compatible primitives");
    out.push(`- Tokens: ${paths.theme}, imported by ${paths.globals}`, "");
  }
  if (isHero) out.push(`The home page is one component: ${paths.component}. Every other page is built from the tokens below, so the second page reads as the same site: ${design.overview}`, "");

  out.push("## Colors", "");
  if (design.colorNote) out.push(design.colorNote, "");
  out.push(table(["Token", "Value", "CSS variable", "Tailwind", "Use"], orderedColors(design.colors).map(([name, value]) => [
    `\`${name}\``, `\`${value}\``, `\`--${name}\``, `\`${utilityFor(name)}\``, design.roles?.[name] ?? COLOR_ROLES[name] ?? "",
  ])), "");

  out.push("## Typography", "", familyList(design, registry), "");
  out.push("Each level is a utility class (`type-<level>`) that sets family, size, line height, tracking and weight together; `text-<level>` sets the size alone. Sizes are fluid between the phone value (390px wide) and the desktop value (1440px).", "");
  out.push(table(["Level", "Class", "Family", "Size (phone → desktop)", "Weight", "Line height", "Tracking", "Use"], Object.entries(design.typography).map(([name, level]) => {
    const { phone, desktop } = sizes(level.size);
    return [
      `\`${name}\``, `\`type-${name}\``, fontName(design, level.font) + (level.variation ? ` (${level.variation})` : ""),
      phone === desktop ? px(desktop) : `${px(phone)} → ${px(desktop)}`, level.weight, level.lineHeight, level.letterSpacing ?? "0",
      `${level.use ?? ""}${level.transform ? ` ${level.transform[0].toUpperCase()}${level.transform.slice(1)}.` : ""}`.trim(),
    ];
  })), "");

  out.push("## Layout", "");
  out.push(`- Spacing steps of 4px: ${Object.entries(space.scale).map(([name, value]) => `\`${name}\` ${value}px`).join(", ")} (Tailwind's own scale, \`p-1\` = 4px, covers these).`);
  out.push(`- Side gutter \`px-gutter\`: ${sizes(space.gutter).phone}px on a phone to ${sizes(space.gutter).desktop}px at 1440px. Section rhythm \`py-section\`: ${sizes(space.section).phone}px to ${sizes(space.section).desktop}px.`);
  out.push(`- Content width \`max-w-content\` (${space.content}px), centred with \`mx-auto\`. ${design.layout ?? ""}`.trim(), "");

  out.push("## Shapes", "");
  out.push(table(["Token", "Value", "Tailwind", "Use"], Object.entries(design.rounded).map(([name, value]) => [
    `\`${name}\``, px(value), `\`rounded-${name}\``, design.roundedUse?.[name] ?? ({ control: "Buttons, inputs, chips.", surface: "Cards, panels, dialogs.", sm: "Small marks, tags, thumbnails.", full: "Avatars, dots, round icon buttons." })[name] ?? "",
  ])), "");

  out.push("## Motion", "");
  out.push(table(["Token", "Duration", "Easing", "Tailwind", "Use"], Object.entries(design.motion).map(([name, item]) => [
    `\`${name}\``, `${item.duration}ms`, `\`${item.easing}\``, `\`duration-(--duration-${name}) ease-${name}\``, item.use ?? "",
  ])), "");
  out.push(`\`animate-entrance\` lifts a block into place once, with the \`entrance\` timing. Use it as \`motion-safe:animate-entrance\`, animate only \`transform\` and \`opacity\`, and never loop. Under \`prefers-reduced-motion: reduce\` nothing moves: the theme turns \`animate-entrance\` off${isHero ? " and the landing page is complete and still" : ""}.`, "");

  out.push("## Components", "");
  out.push(`The front matter's \`components\` entries are the contract. The starter's ${paths.button} already follows it: \`bg-primary text-primary-foreground rounded-control\`, with \`variant="outline"\` and \`variant="ghost"\` for quieter actions.`, "");
  out.push("- **Primary button:** `bg-primary text-primary-foreground type-label-md rounded-control h-11 px-5`, hover `bg-primary/90`, focus `ring-2 ring-ring ring-offset-2`. One per section.");
  out.push("- **Secondary button:** `bg-secondary text-secondary-foreground`, same size and shape.");
  out.push("- **Outline button and inputs:** `bg-background text-foreground border border-border rounded-control h-11`.");
  out.push("- **Card:** `bg-card text-card-foreground rounded-surface p-6`; separate cards with space or a `border-border` hairline before reaching for a shadow.");
  out.push("- **Section:** `bg-background` by default, `bg-muted` to set one apart; inside, `max-w-content mx-auto px-gutter py-section`.");
  out.push("- **Caption and metadata:** `type-label-sm text-muted-foreground`.");
  if (design.components?.notes) for (const note of design.components.notes) out.push(`- ${note}`);
  out.push("");

  out.push("## Building the rest of the site", "");
  const rules = [
    isHero
      ? `Keep the landing page as the home page. Its props (below) cover the brand, the main action and the media folder; its other texts are plain HTML in the core's \`render\` function.`
      : "Start each page with a clear `type-display` or `type-headline-lg` heading, one line of `type-body-lg`, and one primary button.",
    "Section headings use `type-headline-lg`, sub-headings `type-headline-md`, running text `type-body-md` at most 68 characters wide (`max-w-prose`).",
    "Use only the colour tokens. `primary` is for actions and the one highlight per screen, never for large backgrounds.",
    "Stack sections with `py-section`; alternate `bg-background` and `bg-muted` rather than adding borders between them.",
    "New components reuse `rounded-control` for anything clickable and `rounded-surface` for anything that contains content.",
    "Every interactive element has a visible focus state (`focus-visible:ring-2 ring-ring`) and a hit area of at least 44px.",
    ...(design.rules ?? []),
  ];
  for (const rule of rules) out.push(`- ${rule}`);
  out.push("");

  if (isHero) {
    out.push("## Customising the landing page", "");
    out.push(`Pass these props where the page renders it (${paths.page}).`, "");
    out.push(table(["Prop", "Type", "Default", "What it changes"], props.map((prop) => [
      code(prop.name), code(prop.type), prop.default === undefined ? "—" : code(prop.default), prop.description,
    ])), "");
    out.push(`Headlines, sections, prices and other texts are written in \`render\` in ${paths.core}; keep line breaks and lengths close to the original so the composition holds. The prices, people and numbers in it are placeholders: replace them before you publish.`, "");
    out.push(`**Media.** \`media.lock.json\` lists the film and pictures with their checksums, and \`node scripts/fetch-media.mjs\` (which \`dev\` and \`build\` run first) downloads them into \`public/templates-media/${template.id}/\`. They are ignored by Git; the stills the page needs without them are committed. To use your own pictures, put a folder with the same file names under \`public/\` and pass it as \`media\`. Fonts live in \`public${FONT_BASE}/\`. \`NOTICE\` says where both come from.`, "");
  }

  out.push("## Do's and Don'ts", "");
  const dos = [
    "Do keep body text and its background at WCAG AA contrast (4.5:1); the token pairs in the front matter meet it.",
    "Do build new pages from the tokens and the `type-*` classes so they match the first screen.",
    "Don't load fonts from a third-party CDN; add new families to `public/fonts/` with their licence.",
    "Don't introduce new colours, radii or easings without adding them to the tokens here and in the theme.",
    ...(design.donts ?? []),
  ];
  for (const rule of dos) out.push(`- ${rule}`);
  out.push("");

  if (isHero && rest) out.push("## Page reference", "", `How the ${template.name} landing page is built, section by section.`, "", demote(rest), "");
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
