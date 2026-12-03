import type { NextConfig } from "next";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

// The repo keeps one .env at its root (shared with the CLI); Next only reads apps/web/.env by default.
const rootEnv = resolve(__dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Files read from disk at runtime: the offline fixture snapshot and the saved calibration runs.
  // Serverless bundles (Vercel) only contain traced files, so list them explicitly.
  outputFileTracingRoot: resolve(__dirname, "../.."),
  outputFileTracingIncludes: {
    "/*": ["./data/**/*", "../../packages/data/fixtures/**/*"],
  },
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@binwise/engine", "@binwise/data"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
