import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // The live feed is the home page now; keep old /feed links working
    return [{ source: '/feed', destination: '/', permanent: true }];
  },
};

export default nextConfig;
