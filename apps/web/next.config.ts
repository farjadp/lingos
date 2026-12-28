import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Shared TypeScript source from the workspace.
  transpilePackages: ["@lingos/core"],
  turbopack: { root: path.join(__dirname, "../..") },
  // A small self-contained server for the Docker image.
  output: process.env.LINGOS_STANDALONE ? "standalone" : undefined,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // PGlite loads its WASM files from disk, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Development logs would print form values, and those can be passwords and API keys.
  logging: { serverFunctions: false },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
