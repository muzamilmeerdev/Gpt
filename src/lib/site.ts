import type { Metadata } from "next";

export const siteUrl = "https://muzamil-chat.vercel.app";
export const appName = "Zilmivo AI";
export const profilePath = "/muzamil-ahmad-mir";
export const profileUrl = siteUrl + profilePath;
export const github = "https://github.com/muzamilmeerdev";
export const author = {
  "@type": "Person",
  "@id": profileUrl + "#person",
  name: "Muzamil Ahmad Mir",
  url: profileUrl,
  sameAs: [github],
};

export function publicMetadata(path: "/" | typeof profilePath | "/help" | "/privacy", title: string, description: string): Metadata {
  const url = siteUrl + path;
  const images = [{ url: siteUrl + "/zilmivo-ai.png", width: 1200, height: 630, alt: `${appName} built by ${author.name}` }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: path === profilePath ? "profile" : "website",
      siteName: appName, locale: "en_IN", url, title, description, images,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
