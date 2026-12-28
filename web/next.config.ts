import type { NextConfig } from "next";
import path from "node:path";

import componentTagger from "@acebuilder/component-tagger";
import { createMDX } from "fumadocs-mdx/next";

const withTagger = componentTagger();
// Compiles the documentation pages that lib/source.ts collects.
const withMDX = createMDX({ macro: { include: ["lib/source.ts"] } });

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(import.meta.dirname, ".."),
  },
  // Praxis 2.0 is one product: the 1.x production-backend page (/pro) merged into the
  // home page, so its URL (and its share images) keep working as permanent redirects.
  async redirects() {
    return [
      { source: "/pro", destination: "/#try", permanent: true },
      { source: "/pro/:path*", destination: "/", permanent: true },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "assets.aceternity.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default withTagger(withMDX(nextConfig));
