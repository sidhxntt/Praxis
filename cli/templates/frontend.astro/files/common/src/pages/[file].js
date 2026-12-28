// /robots.txt, /sitemap.xml and /llms.txt, written at build time from
// site.json and PUBLIC_APP_URL.
import site from "../../site.json";
import { LOCAL_URL, siteFiles, siteUrl } from "../../seo.mjs";

const files = () => siteFiles(site, siteUrl(import.meta.env.PUBLIC_APP_URL, LOCAL_URL.astro));

export function getStaticPaths() {
  return Object.keys(files()).map((file) => ({ params: { file } }));
}

export function GET({ params }) {
  return new Response(files()[params.file]);
}
