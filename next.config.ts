import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
if (basePath && !/^(\/[A-Za-z0-9._-]+)+$/.test(basePath)) {
  throw new Error("NEXT_PUBLIC_BASE_PATH must be empty or look like /Maison-Ember");
}

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  // These two stop `next dev` from writing an AGENTS.md file into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
