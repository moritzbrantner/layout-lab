import type { NextConfig } from "next";
import { resolve } from "node:path";

const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  // Both are used from source, which needs no build when they are installed.
  transpilePackages: ["@moritzbrantner/charts", "@moritzbrantner/tables"],
  // The Benchmarks page reads the committed results outside of web/.
  turbopack: { root: resolve(import.meta.dirname, "..") },
  images: {
    unoptimized: true,
  },
  basePath: isGitHubActions ? "/layout-lab" : "",
  assetPrefix: isGitHubActions ? "/layout-lab/" : undefined,
};

export default nextConfig;
