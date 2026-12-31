import Link from "next/link";
import { appName, author, profilePath, publicMetadata, siteUrl } from "@/lib/site";
import ChatClient from "./chat-client";
import { IntroVideo } from "./intro-video";
import { JsonLd } from "./json-ld";

const description = "Ask questions about PDFs, debug code and get step-by-step screen guidance with Zilmivo AI, an AI chat app by Muzamil Ahmad Mir from Bandipora, Kashmir.";
export const metadata = publicMetadata("/", "Zilmivo AI – AI Chat & Screen Assistant by Muzamil Ahmad Mir", description);

export default function Home() {
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": siteUrl + "/#website",
        url: siteUrl + "/",
        name: appName,
        description,
        author,
        inLanguage: "en",
        mainEntity: {
          "@type": "WebApplication",
          "@id": siteUrl + "/#app",
          name: appName,
          url: siteUrl + "/",
          image: siteUrl + "/icon-512.png",
          author: { "@id": author["@id"] },
          applicationCategory: "ProductivityApplication",
          operatingSystem: "Web browser",
          description,
          installUrl: siteUrl + "/android",
          featureList: ["AI chat", "PDF questions", "Coding assistance", "Screen guidance"],
        },
      }} />
      <ChatClient>
        <section className="login-intro" aria-labelledby="site-name">
          <IntroVideo />
          <h1 id="site-name"><span className="app-mark" aria-hidden="true" />{appName}</h1>
          <p className="intro-question">What are you<br />curious about?</p>
          <footer>
            <Link className="maker-signature" href={profilePath}>
              <span>Built by · Bandipora, Kashmir</span>
              <strong>{author.name} <span aria-hidden="true">↗</span></strong>
            </Link>
          </footer>
        </section>
      </ChatClient>
    </>
  );
}
