import type { NextConfig } from "next";
const config: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: (process.env.API_ORIGIN || "http://127.0.0.1:4000") + "/api/:path*" }];
  },
  experimental: { proxyClientMaxBodySize: "24mb", proxyTimeout: 90000 }
};
export default config;
