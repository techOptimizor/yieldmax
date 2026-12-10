import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Meteora DLMM SDK's ESM build has a broken Anchor import; let Node load its CommonJS build on the server.
  serverExternalPackages: ["@meteora-ag/dlmm", "@coral-xyz/anchor"],
};

export default nextConfig;
