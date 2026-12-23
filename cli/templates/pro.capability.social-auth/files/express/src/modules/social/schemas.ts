import { z } from "zod";

/**
 * Request and response shapes of the social module (openapi/openapi.yaml has
 * the same contract as SocialIdentity and the provider parameter).
 */

export const providerParamsSchema = z.object({
  provider: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "Use a provider name such as github or google."),
});

/** What the provider appends to the callback URL. Unknown parameters are ignored. */
export const callbackQuerySchema = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(512).optional(),
  // RFC 6749 4.1.2.1: access_denied when the user declines, among others.
  error: z
    .string()
    .regex(/^[\x20-\x7e]{1,128}$/)
    .optional(),
});

export type CallbackQuery = z.output<typeof callbackQuerySchema>;

export type { SocialIdentity } from "../../platform/oauth.js";
