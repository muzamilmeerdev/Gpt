import type { Metadata } from "next";
import { siteUrl } from "@/lib/site";
import "./globals.css";
import "./public.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "OpenChat", template: "%s | OpenChat" },
  applicationName: "OpenChat",
  authors: [{ name: "Muzamil Ahmad Mir", url: "/muzamil-ahmad-mir" }],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
