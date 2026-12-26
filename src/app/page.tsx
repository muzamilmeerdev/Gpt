import Link from "next/link";
import { appName, author, profilePath, publicMetadata, siteUrl } from "@/lib/site";
import ChatClient from "./chat-client";
import { IntroVideo } from "./intro-video";
import { JsonLd } from "./json-ld";

const description = "New GPT is an independent AI chat app built by Muzamil Ahmad Mir from Bandipora, Kashmir. Ask questions about your notes, work on code and revisit saved chats.";
export const metadata = publicMetadata("/", "New GPT – AI Chat Built by Muzamil Ahmad Mir", description);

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
      }} />
      <ChatClient>
        <section className="login-intro" aria-labelledby="site-name">
          <IntroVideo />
          <h1 id="site-name"><span className="app-mark" aria-hidden="true" />{appName}</h1>
          <p className="intro-question">What are you<br />curious about?</p>
          <footer>
            <span>Built by <Link href={profilePath}>{author.name} <span aria-hidden="true">↗</span></Link><span className="intro-place"> · Bandipora, Kashmir</span></span>
            <a href="https://www.pinterest.com/pin/1114359501579708411/" target="_blank" rel="noopener noreferrer" aria-label="Original video on Pinterest">Video <span aria-hidden="true">↗</span></a>
          </footer>
        </section>
      </ChatClient>
    </>
  );
}
