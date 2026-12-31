import Link from "next/link";
import Image from "next/image";
import { AppLinks } from "../app-tools";
import { appName, author, github, nameArt, profilePath, profileUrl, publicMetadata, screenName, siteUrl } from "@/lib/site";
import { JsonLd } from "../json-ld";

const college = "CASET College of Computer Science";
const description = `Muzamil Ahmad Mir is a BCA student from Bandipora, Kashmir, studying at CASET College of Computer Science in Srinagar and building ${appName}.`;
export const metadata = publicMetadata(profilePath, `Muzamil Ahmad Mir – Creator of ${appName} & BCA Student in Kashmir`, description);

export default function Profile() {
  return (
    <main className="maker maker-profile">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        url: profileUrl,
        name: author.name,
        description,
        isPartOf: { "@id": siteUrl + "/#website" },
        primaryImageOfPage: { "@type": "ImageObject", url: siteUrl + nameArt, caption: "Muzamil Ahmad Mir in 3D lettering" },
        mainEntity: {
          ...author,
          description,
          knowsAbout: ["Next.js", "TypeScript", "Android screen sharing"],
          homeLocation: { "@type": "Place", name: "Bandipora, Kashmir" },
          affiliation: {
            "@type": "CollegeOrUniversity", name: college, url: "https://casetcollege.in/",
            address: { "@type": "PostalAddress", addressLocality: "Srinagar", addressCountry: "IN" },
          },
        },
      }} />
      <div className="profile-cover">
        <header className="maker-nav">
          <Link href="/" className="maker-brand"><span className="app-mark" aria-hidden="true" />{appName}</Link>
          <a href={github} rel="me">GitHub <span aria-hidden="true">↗</span></a>
        </header>
        <h1 className="name-sculpture">
          <span className="sr-only">{author.name}</span>
          <Image src={nameArt} alt="" width={1734} height={907} sizes="(max-width: 800px) 100vw, 840px" preload />
        </h1>
        <p className="profile-caption">Creator of {appName} <span aria-hidden="true">✦</span> Bandipora, Kashmir</p>
      </div>
      <article>
        <section className="maker-project" aria-labelledby="about-me">
          <div>
            <p className="maker-label">About me</p>
            <h2 id="about-me">From Bandipora<br />to Srinagar</h2>
          </div>
          <div>
            <p>I’m Muzamil Ahmad Mir, a BCA student from Bandipora, Kashmir. I study computer applications at <a href="https://casetcollege.in/">{college}</a> in Srinagar.</p>
            <p>I built {appName} for questions about notes, code and the apps people use. When an error is hard to describe, the screen assistant lets you show it what you see.</p>
            <div className="maker-links">
              <Link href="/">Open {appName} <span aria-hidden="true">→</span></Link>
              <Link href="/android">Get the Android app</Link>
            </div>
          </div>
        </section>
        <section className="maker-project" aria-labelledby="project-name">
          <div>
            <p className="maker-label">My project</p>
            <h2 id="project-name">{appName}</h2>
          </div>
          <div>
            <p>With {screenName}, you can share an editor window and ask what a compiler error means. On Android, you can <Link href="/help#android">ask by voice</Link> while looking at another app. Hide passwords and personal messages before you share.</p>
            <p>For revision, attach a PDF of your notes and ask, “Can you walk me through the first example, then give me a similar problem to solve?” You can come back to a saved chat with your solution.</p>
            <p>{appName} uses Next.js and TypeScript for the app and Supabase for accounts, chat history and file storage. The source code is on GitHub.</p>
            <div className="maker-links">
              <a href={github + "/Gpt"}>View source <span aria-hidden="true">↗</span></a>
              <Link href="/help#contact">Contact me</Link>
            </div>
          </div>
        </section>
      </article>
      <AppLinks />
    </main>
  );
}
