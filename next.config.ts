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
    const privatePages = ["/api/:path*", "/reset-password"].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
    return [...privatePages, {
      source: "/zilmivo-screen-3.0.apk",
      headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: 'attachment; filename="zilmivo-screen-3.0.apk"' },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    }];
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
