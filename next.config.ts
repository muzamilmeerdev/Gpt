import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PDF.js loads native canvas bindings at runtime, outside the bundler's import graph.
  serverExternalPackages: ["pdf-parse"],
  outputFileTracingIncludes: {
    "/api/upload": ["./node_modules/@napi-rs/canvas/**/*", "./node_modules/@napi-rs/canvas-*/**/*.node"],
  },
  async redirects() {
    return [{ source: "/new-gpt.png", destination: "/zilmivo-ai.png", permanent: true }];
  },
  async headers() {
    return ["/api/:path*", "/reset-password"].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
  },
  cacheComponents: true,
  partialPrefetching: true,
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
