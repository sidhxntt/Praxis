import { z } from "zod";

/** Request and response shapes of the links module. */

export const SLUG = /^[a-z0-9-]{3,40}$/;

const target = z
  .string({ error: "Enter a URL." })
  .trim()
  .min(1, "Enter a URL.")
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Use an http or https URL.");

export const createLinkSchema = z.strictObject({
  target,
  slug: z.string().regex(SLUG, "Use 3 to 40 lowercase letters, digits and dashes.").optional(),
});

export type CreateLinkInput = z.output<typeof createLinkSchema>;

export interface PublicLink {
  id: string;
  slug: string;
  target: string;
  clicks: number;
  createdAt: string;
}
