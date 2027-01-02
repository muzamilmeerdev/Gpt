import type { NextConfig } from "next";
import releases from "./public/android-releases.json";

const nextConfig: NextConfig = {
  // PDF.js loads native canvas bindings at runtime, outside the bundler's import graph.
  serverExternalPackages: ["pdf-parse"],
  outputFileTracingIncludes: {
    "/api/upload": ["./node_modules/@napi-rs/canvas/**/*", "./node_modules/@napi-rs/canvas-*/**/*.node"],
  },
  async redirects() {
    // Legacy download links were shared directly before the Android apps were renamed.
    return [
      { source: "/new-gpt.png", destination: "/opengraph-image", permanent: false },
      { source: "/zilmivo-ai.png", destination: "/opengraph-image", permanent: false },
      ...["zilmivo-ai-1.0.apk", "muzamil-mir-ai-1.1.apk", "muzamil-mir-ai-1.2.apk", "muzamil-mir-ai-1.3.apk", "muzamil-mir-ai-1.4.apk", "muzamil-mir-ai-1.5.apk", "muzamil-mir-ai-1.6.apk", "muzamil-mir-ai-1.7.apk", "muzamil-mir-ai-1.8.apk", "muzamil-mir-ai-1.9.apk", "muzamil-mir-ai-1.10.apk"].map(file => ({
        source: "/" + file, destination: "/" + releases.chat.file, permanent: false,
      })),
      ...["zilmivo-screen-1.0.apk", "zilmivo-screen-2.0.apk", "zilmivo-screen-3.0.apk", "zilmivo-screen-3.1.apk", "muzamil-mir-screen-3.2.apk", "muzamil-mir-screen-3.3.apk", "muzamil-mir-screen-3.4.apk", "muzamil-mir-screen-3.5.apk", "muzamil-mir-screen-3.6.apk", "muzamil-mir-screen-3.7.apk", "muzamil-mir-screen-3.8.apk", "muzamil-mir-screen-3.9.apk", "muzamil-mir-screen-3.10.apk", "muzamil-mir-screen-3.11.apk", "muzamil-mir-screen-3.12.apk"].map(file => ({
        source: "/" + file, destination: "/" + releases.screen.file, permanent: false,
      })),
    ];
  },
  async headers() {
    const privatePages = ["/api/:path*", "/reset-password"].map((source) => ({
      source,
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }));
    const downloads = [releases.chat.file, releases.screen.file].map(file => ({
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
