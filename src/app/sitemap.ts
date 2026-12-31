import type { MetadataRoute } from "next";
import { nameArt, profileUrl, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: siteUrl + "/" },
    { url: profileUrl, images: [siteUrl + nameArt] },
    { url: siteUrl + "/android" },
    { url: siteUrl + "/help" },
    { url: siteUrl + "/privacy" },
  ];
}
