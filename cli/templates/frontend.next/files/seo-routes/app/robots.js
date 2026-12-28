// /robots.txt, written at build time. SITE_URL comes from next.config.mjs.
/** @returns {import("next").MetadataRoute.Robots} */
export default function robots() {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${process.env.SITE_URL}/sitemap.xml` };
}
