import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { source } from "@/lib/source";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: `${SITE_URL}/`, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/preview`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/prompts`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    ...source.getPages().map((page) => ({
      url: `${SITE_URL}${page.url}`,
      lastModified,
      changeFrequency: "weekly" as const,
      priority: page.url === "/docs" ? 0.9 : 0.6,
    })),
  ];
}
