import { randomBytes } from "node:crypto";
import { LinkNotFoundError, SlugTakenError } from "./errors.js";
import type { LinkRecord, LinksRepository } from "./repository.js";
import type { CreateLinkInput, PublicLink } from "./schemas.js";

/** Business rules of short links. Knows nothing about HTTP. */

export interface LinksServiceDependencies {
  links: LinksRepository;
}

export const publicLink = (link: LinkRecord): PublicLink => ({
  id: link.id,
  slug: link.slug,
  target: link.target,
  clicks: link.clicks,
  createdAt: link.createdAt,
});

export function createLinksService({ links }: LinksServiceDependencies) {
  const freeSlug = (): string => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = randomBytes(5).toString("hex").slice(0, 8);
      if (!links.findBySlug(candidate)) return candidate;
    }
    throw new SlugTakenError();
  };

  return {
    create(userId: string, input: CreateLinkInput): PublicLink {
      if (input.slug !== undefined && links.findBySlug(input.slug)) throw new SlugTakenError();
      return publicLink(links.create({
        slug: input.slug ?? freeSlug(),
        target: new URL(input.target).toString(),
        clicks: 0,
        userId,
      }));
    },

    list(userId: string): PublicLink[] {
      return links.list((link) => link.userId === userId).map(publicLink);
    },

    get(slug: string): PublicLink {
      const link = links.findBySlug(slug);
      if (!link) throw new LinkNotFoundError();
      return publicLink(link);
    },

    /** Counts the visit and returns where to send the visitor. */
    visit(slug: string): string {
      const link = links.findBySlug(slug);
      if (!link) throw new LinkNotFoundError();
      links.countClick(link.id);
      return link.target;
    },
  };
}

export type LinksService = ReturnType<typeof createLinksService>;
