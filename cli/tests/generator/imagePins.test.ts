import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * Every container image a template names is pinned to an exact release:
 * a tag with the full version (1.30.3-alpine, v25.3.6, 3.13.18-slim-trixie),
 * or a digest. A floating tag (17-alpine, 1.27-alpine, latest, a major alone,
 * or no tag) changes under a generated project without a commit.
 *
 * Images are found where a file uses one: Dockerfile FROM lines, Compose,
 * Kubernetes and GitHub Actions `image:` keys (also inside manifest patch
 * strings), Terraform `image = "..."`. Every other mention of those images
 * (a `docker run` in a README or an error message) is checked too.
 */

const templatesRoot = path.resolve(__dirname, "../../templates");

/** The built gallery bundle is minified site code, not a template that names images. */
const SKIPPED_DIRECTORIES = new Set(["node_modules", "gallery"]);
const BINARY = /\.(png|jpe?g|webp|gif|ico|avif|woff2?|ttf|otf|pdf|zip|gz)$/i;

/**
 * Images that are the project's own, built from its Dockerfile: Kustomize's
 * placeholder, which the release pipeline replaces with `kustomize edit set
 * image` and a digest (infra.kubernetes/files/common/k8s/base/kustomization.yaml).
 */
const PROJECT_IMAGES = new Set(["praxis-api"]);

/** PostgreSQL numbers its releases major.minor: 17.12 is an exact release. */
const TWO_PART_RELEASES = new Set(["postgres"]);

const DIGEST = /@sha256:[0-9a-f]{64}$/;
const EXACT_TAG = /^v?\d+\.\d+\.\d+(?:[-.][A-Za-z0-9]+)*$/;
const EXACT_TWO_PART_TAG = /^\d+\.\d+(?:-[A-Za-z0-9.]+)?$/;
const FLOATING_CHANNELS = /^(latest|alpine|slim|lts|stable|mainline|current|edge|nonroot)(-|$)/;

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : files(full);
    return BINARY.test(entry.name) ? [] : [full];
  });
}

interface ImageReference {
  reference: string;
  file: string;
}

/** Splits name[:tag][@digest]; a registry port (host:5000/name) is part of the name. */
function parse(reference: string): { name: string; tag?: string; digest?: string } {
  const [withoutDigest, digest] = reference.split("@");
  const slash = withoutDigest.lastIndexOf("/");
  const colon = withoutDigest.lastIndexOf(":");
  if (colon > slash) return { name: withoutDigest.slice(0, colon), tag: withoutDigest.slice(colon + 1), digest };
  return { name: withoutDigest, digest };
}

/** Why `reference` is not an exact pin, or undefined when it is. */
function notExact(reference: string): string | undefined {
  if (DIGEST.test(reference)) return undefined;
  const { name, tag } = parse(reference);
  if (!tag) return "no tag (Docker pulls latest)";
  const base = name.split("/").pop() ?? name;
  if (TWO_PART_RELEASES.has(base) && EXACT_TWO_PART_TAG.test(tag)) return undefined;
  if (EXACT_TAG.test(tag)) return undefined;
  return `tag ${tag} is not an exact release`;
}

// FROM in a Dockerfile; image: at the start of a line, or after an escaped newline inside a JSON string.
const DOCKERFILE = /(^|\.)Dockerfile(\.|$)/i;
const FROM = /^[ \t]*FROM[ \t]+(?:--platform=\S+[ \t]+)?(\S+)(?:[ \t]+[Aa][Ss][ \t]+(\S+))?/gm;
const IMAGE_KEY = /(?:^|\\n|\n)[ \t]*(?:-[ \t]*)?image:[ \t]*["']?([^\s"'\\]+)/g;
const TERRAFORM_USE = /\bimage\s*=\s*"([^"]+)"/g;

function scan(): { uses: ImageReference[]; mentions: ImageReference[] } {
  const uses: ImageReference[] = [];
  const texts = files(templatesRoot).map((file) => ({ file: path.relative(templatesRoot, file), text: readFileSync(file, "utf8") }));
  for (const { file, text } of texts) {
    const stages = new Set<string>();
    const found: string[] = [];
    if (DOCKERFILE.test(path.basename(file))) {
      for (const match of text.matchAll(FROM)) {
        if (match[2]) stages.add(match[2].toLowerCase());
        found.push(match[1]);
      }
    }
    for (const match of text.matchAll(IMAGE_KEY)) found.push(match[1]);
    for (const match of text.matchAll(TERRAFORM_USE)) found.push(match[1]);
    for (const reference of found) {
      if (/\{\{|\$\{|\$[A-Z_]/.test(reference)) continue; // a template token or build argument: the project's own image
      if (stages.has(reference.toLowerCase()) || reference === "scratch") continue;
      if (PROJECT_IMAGES.has(parse(reference).name)) continue;
      uses.push({ reference, file });
    }
  }
  // Any other mention of an image the templates use: name:tag after a space, quote, backtick or line start.
  const names = [...new Set(uses.map((use) => parse(use.reference).name))];
  const mentions: ImageReference[] = [];
  for (const { file, text } of texts) {
    for (const name of names) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
      // A tag that is only digits is a host:port (postgres:5432), and one without a digit
      // is a module specifier (node:crypto), unless it is a floating channel (latest, alpine, lts, ...).
      const mention = new RegExp(`(?:^|[\\s"'\`(=])(${escaped}:(?![0-9]+(?![A-Za-z0-9._-]))[A-Za-z0-9._-]+(?:@sha256:[0-9a-f]{64})?)`, "gm");
      for (const match of text.matchAll(mention)) {
        const tag = parse(match[1]).tag ?? "";
        if (/\d/.test(tag) || FLOATING_CHANNELS.test(tag)) mentions.push({ reference: match[1], file });
      }
    }
  }
  return { uses, mentions };
}

describe("container images in templates", () => {
  const { uses, mentions } = scan();

  it("finds the images the templates use", () => {
    const names = new Set(uses.map((use) => parse(use.reference).name));
    for (const expected of ["postgres", "redis", "nginx", "node", "python", "golang", "grafana/k6", "gcr.io/distroless/nodejs24-debian13"]) {
      expect(names, expected).toContain(expected);
    }
    expect(uses.length).toBeGreaterThan(40);
  });

  it("pins every image to an exact release (a full version tag or a digest)", () => {
    const floating = [...uses, ...mentions]
      .map(({ reference, file }) => ({ reference, file, reason: notExact(reference) }))
      .filter((entry) => entry.reason !== undefined)
      .map(({ reference, file, reason }) => `${file}: ${reference} (${reason})`);
    expect([...new Set(floating)]).toEqual([]);
  });

  it("the check refuses floating tags", () => {
    for (const reference of ["nginx:1.27-alpine", "postgres:17-alpine", "postgres:17", "redis:8.8-alpine", "node:22-alpine", "node:22", "redis:latest", "redis", "ghcr.io/org/app:main"]) {
      expect(notExact(reference), reference).toBeDefined();
    }
    for (const reference of ["nginx:1.30.3-alpine", "postgres:17.12-alpine", "redis:8.8.6-alpine", "node:22.24.0-alpine", "docker.redpanda.com/redpandadata/redpanda:v25.3.6", "gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5", "localhost:5000/app:1.2.3"]) {
      expect(notExact(reference), reference).toBeUndefined();
    }
  });
});
