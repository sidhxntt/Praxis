import site from "../../site.json";

// /llms.txt: a short description of the site for AI assistants, written at build time.
export const dynamic = "force-static";

export function GET() {
  const links = site.pages.map((page) => `- [${page.title}](${process.env.SITE_URL}${page.path})`);
  const text = [`# ${site.name}`, "", `> ${site.description}`, "", "## Pages", "", ...links, ""].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
