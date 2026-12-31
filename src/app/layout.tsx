import type { Metadata, Viewport } from "next";
import { appName, author, profilePath, siteUrl } from "@/lib/site";
import { AppTools } from "./app-tools";
import "./globals.css";
import "./public.css";
import "./brand.css";
import "./downloads.css";
import "./chat.css";
import "./live.css";

export const viewport: Viewport = { themeColor: "#103d42", interactiveWidget: "resizes-content" };

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: appName, template: "%s | " + appName },
  applicationName: appName,
  creator: author.name,
  authors: [{ name: author.name, url: profilePath }],
  appleWebApp: { capable: true, title: appName, statusBarStyle: "default" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col"><AppTools>{children}</AppTools></body>
    </html>
  );
}
