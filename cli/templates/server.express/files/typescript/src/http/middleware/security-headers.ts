import type { RequestHandler } from "express";
import helmet from "helmet";

/**
 * Helmet's defaults for a JSON API, tightened: no framing at all, no referrer,
 * a content security policy that loads nothing, and HSTS in production only
 * (a development server on http://localhost must not pin HTTPS in the browser).
 */
export function securityHeaders(options: { isProduction: boolean }): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] },
    },
    xFrameOptions: { action: "deny" },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: options.isProduction ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });
}
