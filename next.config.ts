import type { NextConfig } from "next";

const isDembaLocalMode = process.env.DEMBA_LOCAL_MODE === '1';

const nextConfig: NextConfig = {
  ...(isDembaLocalMode ? { output: 'standalone' as const } : {}),
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  async headers() {
    if (isDembaLocalMode) return [];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none';" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },
};

export default nextConfig;
