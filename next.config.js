// next.config.js
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Bundle optimization
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "framer-motion"],
  },

  // Security & performance headers
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-DNS-Prefetch-Control", value: "on" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
    ];
  },

  // Proxy Binance REST API to avoid CORS in production
  async rewrites() {
    return [
      {
        source: "/api/binance/:path*",
        destination: "https://api.binance.com/:path*",
      },
    ];
  },

  webpack(config) {
    // Suppress technicalindicators warnings
    config.resolve.fallback = { ...config.resolve.fallback, fs: false };
    return config;
  },
};

module.exports = nextConfig;
