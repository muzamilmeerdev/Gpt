import type { NextConfig } from "next";
import releases from "./public/android-releases.json";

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
    const downloads = [releases.chat.file, releases.screen.file, "zilmivo-ai-1.0.apk", "zilmivo-screen-3.1.apk", "zilmivo-screen-3.0.apk", "zilmivo-screen-2.0.apk", "zilmivo-screen-1.0.apk"].map(file => ({
      source: "/" + file,
      headers: [
        { key: "Content-Type", value: "application/vnd.android.package-archive" },
        { key: "Content-Disposition", value: `attachment; filename="${file}"` },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Robots-Tag", value: "noindex" },
      ],
    }));
    return [...privatePages, ...downloads, {
      source: "/android-releases.json",
      headers: [
        { key: "Cache-Control", value: "no-store" },
        { key: "X-Robots-Tag", value: "noindex" },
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
