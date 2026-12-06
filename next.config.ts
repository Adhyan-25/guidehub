import type { NextConfig } from "next";

// Two builds from one codebase:
// - default: full app with route handlers (import jobs, stored guides).
// - STATIC_EXPORT=1: sample-data-only static site for hosted previews. Route handlers
//   (route.ts) are left out by limiting page extensions to .tsx.
const isStatic = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = isStatic
  ? {
      output: "export",
      images: { unoptimized: true },
      pageExtensions: ["tsx"],
      env: { NEXT_PUBLIC_STATIC_PREVIEW: "1" },
    }
  : {
      // "standalone" makes a self-contained server in .next/standalone (used by the Dockerfile).
      output: "standalone",
      serverExternalPackages: ["pg"],
      devIndicators: false,
    };

export default nextConfig;
