import type { NextConfig } from "next";

// Brands' product photos are served from Supabase storage
const storage = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL) : null;

const nextConfig: NextConfig = {
  images: { remotePatterns: storage ? [{ protocol: "https", hostname: storage.hostname, pathname: "/storage/v1/object/public/product-photos/**" }] : [] },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Brand applications carry up to two 2 MB certificates; Vercel accepts 4.5 MB a request
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
};

export default nextConfig;
