import path from "node:path";
import type { NextConfig } from "next";
import { chooseFont } from "./src/font/choose";
import { config } from "./src/lib/config";

const font = chooseFont(process.env, path.join(__dirname, "private-font"));

const nextConfig: NextConfig = {
  // Plain files for any static host. No server, database or key belongs to this site.
  output: "export",
  // /privacy/ is a folder with an index.html, which is also how the exported public pages are saved.
  trailingSlash: true,
  // The site may live under a path, as project pages on GitHub do.
  basePath: config.basePath,
  transpilePackages: ["@lingos/core"],
  turbopack: {
    root: path.join(__dirname, "../.."),
    // Only the chosen font is ever opened, so a build with Rubik cannot contain the bought one.
    resolveAlias: { "site-font": `./src/font/${font}.ts` },
  },
};

export default nextConfig;
