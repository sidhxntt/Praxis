// Short links: create, list, read, and the counting redirect.

import { randomBytes } from "node:crypto";
import { collection } from "../store.js";
import { conflict, notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const links = collection();

const SLUG = /^[a-z0-9-]{3,40}$/;

export const publicLink = (link) => ({
  id: link.id,
  slug: link.slug,
  target: link.target,
  clicks: link.clicks,
  createdAt: link.createdAt,
});

const bySlug = (slug) => links.all((link) => link.slug === slug)[0];

function validTarget(value) {
  if (typeof value !== "string" || value.trim() === "") return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
}

function newSlug() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = randomBytes(5).toString("hex").slice(0, 8);
    if (!bySlug(candidate)) return candidate;
  }
  throw conflict("could not make a free slug");
}

export const linkRoutes = [
  {
    method: "POST",
    path: "/api/v1/links",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const target = validTarget(ctx.body?.target);
      if (!target) throw unprocessable("validation failed", { target: ["Use an http or https URL."] });
      const given = ctx.body?.slug;
      if (given !== undefined && (typeof given !== "string" || !SLUG.test(given))) {
        throw unprocessable("validation failed", { slug: ["Use 3 to 40 lowercase letters, digits and dashes."] });
      }
      if (given !== undefined && bySlug(given)) throw conflict("this slug is already taken");
      const link = links.insert({ slug: given ?? newSlug(), target, clicks: 0, userId: user.id });
      return { status: 201, body: publicLink(link) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/links",
    handler: (ctx) => {
      const user = requireUser(ctx);
      return { status: 200, body: { items: links.all((link) => link.userId === user.id).map(publicLink) } };
    },
  },
  {
    method: "GET",
    path: "/api/v1/r/:slug",
    handler: (ctx) => {
      const link = bySlug(ctx.params.slug);
      if (!link) throw notFound("link not found");
      links.update(link.id, { clicks: link.clicks + 1 });
      return { status: 302, headers: { location: link.target }, body: undefined };
    },
  },
  {
    method: "GET",
    path: "/api/v1/links/:slug",
    handler: (ctx) => {
      const link = bySlug(ctx.params.slug);
      if (!link) throw notFound("link not found");
      return { status: 200, body: publicLink(link) };
    },
  },
];
