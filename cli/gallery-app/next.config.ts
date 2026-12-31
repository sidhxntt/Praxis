import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  poweredByHeader: false,
  // A random id would change the committed bundle on every build.
  generateBuildId: () => "praxis",
};

export default nextConfig;
