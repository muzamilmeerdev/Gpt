import Link from "next/link";
import { appName, author, profilePath, publicMetadata, siteUrl } from "@/lib/site";
import ChatClient from "./chat-client";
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
        <section className="lake-intro" aria-labelledby="site-name">
          <div className="lake-copy">
            <h1 id="site-name"><span className="app-mark" aria-hidden="true" />{appName}</h1>
            <p className="lake-title">What are you<br />curious about?</p>
            <p className="lake-summary">Ask AI a question about your notes, work through a coding problem or pick up a conversation where you left off.</p>
          </div>
          <p className="lake-credit">Built by <Link href={profilePath}>{author.name} <span aria-hidden="true">↗</span></Link><span className="lake-place"> · Bandipora, Kashmir</span></p>
        </section>
      </ChatClient>
    </>
  );
}
