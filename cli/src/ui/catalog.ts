import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** Every landing-page template Praxis has, whether or not this build ships it. */
export const TEMPLATE_IDS = [
  "duck",
  "futura",
  "j33",
  "jovi",
  "omni",
  "oqo",
  "scan",
  "sphere",
  "turbo",
  "void",
] as const;

export type UiStyleId = (typeof TEMPLATE_IDS)[number];

const TEMPLATES_ROOT = path.resolve(__dirname, "../../templates");

/**
 * The templates this build ships, in alphabetical order: a template is in the
 * catalog once its folder has the manifest build-design.mjs writes. Its name,
 * description, traits, theme and frameworks are read from that manifest, so
 * adding a template never changes this file.
 */
export const UI_STYLE_IDS = TEMPLATE_IDS.filter((id) =>
  existsSync(path.join(TEMPLATES_ROOT, `ui.${id}`, "manifest.json"))) as [UiStyleId, ...UiStyleId[]];

/** Every frontend framework a template can ship for, in the order Praxis lists frameworks. */
export const HERO_FRAMEWORK_ORDER = ["next", "vite", "vue", "astro", "angular"] as const;
export type HeroFramework = (typeof HERO_FRAMEWORK_ORDER)[number];

/**
 * The frameworks one template ships for. This is data in the template's own folder:
 * templates/ui.<id>/manifest.json has an overlay for each framework it
 * supports (build-design.mjs writes them from "frameworks" in its
 * template.json), so a template gains a framework without any change here.
 */
export function uiStyleFrameworks(style: UiStyleId, templatesRoot: string = TEMPLATES_ROOT): readonly HeroFramework[] {
  const declared = new Set((readManifest(style, templatesRoot).overlays ?? []).map((overlay) => overlay.framework));
  return HERO_FRAMEWORK_ORDER.filter((framework) => declared.has(framework));
}

interface CatalogManifest {
  overlays?: Array<{ framework?: string }>;
  /** What the gallery and the selectors show, from the template's template.json. */
  template: { name: string; description: string; traits: string[]; theme: UiStyleSummary["theme"] };
}

function readManifest(style: UiStyleId, templatesRoot: string = TEMPLATES_ROOT): CatalogManifest {
  return JSON.parse(readFileSync(path.join(templatesRoot, `ui.${style}`, "manifest.json"), "utf8")) as CatalogManifest;
}

/** Whether this template ships for this framework. */
export function supportsUiTemplate(style: string, framework: string | undefined): boolean {
  const summary = UI_STYLES.find((item) => item.id === style);
  return Boolean(summary && (summary.frameworks as readonly string[]).includes(framework ?? ""));
}

/** The templates offered for a framework. */
export function uiStylesFor(framework: string | undefined): readonly UiStyleSummary[] {
  return UI_STYLES.filter((style) => supportsUiTemplate(style.id, framework));
}

/** The frameworks at least one template ships for. */
export function uiTemplateFrameworks(): readonly HeroFramework[] {
  const union = new Set(UI_STYLES.flatMap((style) => style.frameworks));
  return HERO_FRAMEWORK_ORDER.filter((framework) => union.has(framework));
}

/** Whether any template ships for this framework. */
export function supportsUiTemplates(framework: string | undefined): boolean {
  return (uiTemplateFrameworks() as readonly string[]).includes(framework ?? "");
}

/** ["next", "vite", "vue"] → "next, vite or vue". */
export function frameworkList(frameworks: readonly string[]): string {
  if (frameworks.length < 2) return frameworks.join("");
  return `${frameworks.slice(0, -1).join(", ")} or ${frameworks[frameworks.length - 1]}`;
}

/** Why a template cannot be used with a framework. */
export function unsupportedUiTemplateMessage(style: string, framework: string | undefined): string {
  const summary = UI_STYLES.find((item) => item.id === style);
  const frameworks = summary ? frameworkList(summary.frameworks) : "no framework";
  return `UI template "${style}" ships for ${frameworks}, not ${framework ?? "this frontend"}: choose one of those frameworks, or a template that ships for ${framework}`;
}

export interface UiStyleSummary {
  id: UiStyleId;
  label: string;
  description: string;
  traits: readonly string[];
  theme: "light" | "dark" | "mixed";
  /** The frameworks this template ships for, from its manifest. */
  frameworks: readonly HeroFramework[];
}

export const UI_STYLES: readonly UiStyleSummary[] = UI_STYLE_IDS.map((id) => {
  const { name, description, traits, theme } = readManifest(id).template;
  return { id, label: name, description, traits, theme, frameworks: uiStyleFrameworks(id) };
});

export function isUiStyleId(value: unknown): value is UiStyleId {
  return typeof value === "string" && (UI_STYLE_IDS as readonly string[]).includes(value);
}
