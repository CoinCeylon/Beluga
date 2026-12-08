import type { NextConfig } from "next";

// One .env at the repo root serves the app, the simulator and the chain CLI.
try {
  process.loadEnvFile("../../.env");
} catch {
  /* no .env: the app runs, Cardano actions are switched off */
}

const nextConfig: NextConfig = {
  transpilePackages: ["@beluga/core", "@beluga/chain"],
  serverExternalPackages: ["@meshsdk/core"],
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
