import type { MetadataRoute } from "next";
import { profileUrl, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: siteUrl + "/" }, { url: profileUrl }];
}
