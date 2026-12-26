import type { MetadataRoute } from "next";
import { appName } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: appName,
    short_name: appName,
    description: "AI chat for study, writing and code. Built by Muzamil Ahmad Mir.",
    lang: "en",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#103d42",
    background_color: "#fafbf8",
    categories: ["productivity", "education"],
    icons: [
      { src: "/icon-192.png?v=2", type: "image/png", sizes: "192x192" },
      { src: "/icon-512.png?v=2", type: "image/png", sizes: "512x512" },
      { src: "/icon-maskable.png?v=2", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Help and installation", url: "/help" },
      { name: "About Muzamil Ahmad Mir", url: "/muzamil-ahmad-mir" },
    ],
  };
}
