import Link from "next/link";
import { author, profilePath, publicMetadata, siteUrl } from "@/lib/site";
import ChatClient from "./chat-client";
import { JsonLd } from "./json-ld";

const description = "Chat about your notes, get help with code and pick up past conversations in OpenChat, an AI chat app by Muzamil Ahmad Mir from Bandipora, Kashmir.";
export const metadata = publicMetadata("/", "OpenChat – AI Chat by Muzamil Ahmad Mir", description);

export default function Home() {
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "WebSite",
        "@id": siteUrl + "/#website",
        url: siteUrl + "/",
        name: "OpenChat",
        description,
        author,
        inLanguage: "en",
      }} />
      <ChatClient>
        <section className="lake-intro" aria-labelledby="site-name">
          <div className="lake-copy">
            <h1 id="site-name"><span className="lake-logo" aria-hidden="true" />OpenChat</h1>
            <p className="lake-title">What are you<br />curious about?</p>
            <p className="lake-summary">Ask AI a question about your notes, work through a coding problem or pick up a conversation where you left off.</p>
          </div>
          <p className="lake-credit">By <Link href={profilePath}>Muzamil Ahmad Mir <span aria-hidden="true">↗</span></Link> · Bandipora, Kashmir</p>
        </section>
      </ChatClient>
    </>
  );
}
