import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Brand applications carry up to two 2 MB certificates; Vercel accepts 4.5 MB a request
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
};

export default nextConfig;
