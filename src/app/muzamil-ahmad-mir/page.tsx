import Link from "next/link";
import { AppLinks } from "../app-tools";
import { appName, author, github, profilePath, profileUrl, publicMetadata, siteUrl } from "@/lib/site";
import { JsonLd } from "../json-ld";

const college = "CASET College of Computer Science";
const description = `Muzamil Ahmad Mir is a BCA student from Bandipora, Kashmir, studying at CASET College of Computer Science in Srinagar and building ${appName}.`;
export const metadata = publicMetadata(profilePath, `Muzamil Ahmad Mir – BCA Student from Bandipora | ${appName}`, description);

export default function Profile() {
  return (
    <main className="maker">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "ProfilePage",
        url: profileUrl,
        name: author.name,
        description,
        isPartOf: { "@id": siteUrl + "/#website" },
        mainEntity: {
          ...author,
          description,
          homeLocation: { "@type": "Place", name: "Bandipora, Kashmir" },
          affiliation: {
            "@type": "CollegeOrUniversity", name: college, url: "https://casetcollege.in/",
            address: { "@type": "PostalAddress", addressLocality: "Srinagar", addressCountry: "IN" },
          },
        },
      }} />
      <header className="maker-nav">
        <Link href="/" className="maker-brand"><span className="app-mark" aria-hidden="true" />{appName}</Link>
        <a href={github} rel="me">GitHub <span aria-hidden="true">↗</span></a>
      </header>
      <article>
        <header className="maker-hero">
          <div className="maker-bio">
            <p className="maker-label">Behind {appName}</p>
            <h1>Muzamil <br />Ahmad Mir</h1>
            <p>I’m from Bandipora, Kashmir, and I’m a BCA student at <a href="https://casetcollege.in/">{college}</a> in Srinagar. I’m studying for a Bachelor of Computer Applications degree.</p>
          </div>
          <div className="maker-art" aria-hidden="true" />
        </header>
        <section className="maker-project" aria-labelledby="project-name">
          <div>
            <p className="maker-label">My project</p>
            <h2 id="project-name">{appName}</h2>
          </div>
          <div>
            <p>I built {appName} to bring AI conversations and study material into one place. You can attach a PDF of your notes, ask for an explanation of a particular example and come back later with a follow-up question.</p>
            <p>A useful programming exercise is to paste a short function and ask {appName} to trace how each variable changes. Try predicting the output first, then run the code to check the answer.</p>
            <p>{appName} uses Next.js and TypeScript for the app and Supabase for accounts, chat history and file storage. The source code is on GitHub.</p>
            <div className="maker-links">
              <Link href="/">Try {appName} <span aria-hidden="true">→</span></Link>
              <a href={github + "/Gpt"}>View source <span aria-hidden="true">↗</span></a>
            </div>
          </div>
        </section>
      </article>
      <AppLinks />
    </main>
  );
}
