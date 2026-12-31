import type { Metadata } from "next";
import releases from "../../public/android-releases.json";

export const siteUrl = "https://muzamil-chat.vercel.app";
export const appName = "Zilmivo AI";
export const profilePath = "/muzamil-ahmad-mir";
export const profileUrl = siteUrl + profilePath;
export const github = "https://github.com/muzamilmeerdev";
export const chatName = releases.chat.name;
export const screenName = releases.screen.name;
export const chatApk = "/" + releases.chat.file;
export const chatVersion = releases.chat.version;
export const screenVersion = releases.screen.version;
export const screenApk = "/" + releases.screen.file;
export const nameArt = "/muzamil-ahmad-mir-3d.png";
export const author = {
  "@type": "Person",
  "@id": profileUrl + "#person",
  name: "Muzamil Ahmad Mir",
  url: profileUrl,
  sameAs: [github],
};

export function publicMetadata(path: "/" | typeof profilePath | "/help" | "/privacy" | "/android", title: string, description: string): Metadata {
  const url = siteUrl + path;
  const images = [path === profilePath
    ? { url: siteUrl + nameArt, width: 1734, height: 907, alt: `${author.name}, creator of ${appName}` }
    : { url: siteUrl + "/zilmivo-ai.png", width: 1200, height: 630, alt: `${appName} built by ${author.name}` }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, googleBot: { "max-image-preview": "large" } },
    openGraph: {
      type: path === profilePath ? "profile" : "website",
      siteName: appName, locale: "en_IN", url, title, description, images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
