import site from "../site.json";

// /sitemap.xml: the public pages listed in site.json. Leave private and utility pages out.
/** @returns {import("next").MetadataRoute.Sitemap} */
export default function sitemap() {
  return site.pages.map((page) => ({ url: `${process.env.SITE_URL}${page.path}` }));
}
