import Link from "next/link";
import { appName, author, chatApk, chatName, chatVersion, profilePath, publicMetadata, screenApk, screenName, screenVersion, siteUrl } from "@/lib/site";
import { AppLinks, WebInstall } from "../app-tools";
import { JsonLd } from "../json-ld";
import { ScreenUpdateNotice } from "../screen-update";

const description = `Download ${chatName} for AI chat and ${screenName} for Android screen sharing. Install or update both apps here.`;
export const metadata = publicMetadata("/android", `Download ${chatName} and ${screenName} for Android`, description);

const downloads = [
  { name: chatName, url: chatApk, version: chatVersion, size: "513 KB", category: "ProductivityApplication",
    copy: "Ask about a PDF, get help with code and return to saved chats. This small app opens the same site using your phone’s browser." },
  { name: screenName, url: screenApk, version: screenVersion, size: "24 MB", category: "UtilitiesApplication",
    copy: "For sound, enable Share device audio before tapping Connect screen. Enter the three digits on the website, tap Connect, then match one number. QR and Share link also work." },
];

export default function Android() {
  return <main className="maker android-apps">
    <JsonLd data={{
      "@context": "https://schema.org",
      "@graph": downloads.map(app => ({
        "@type": "MobileApplication", "@id": siteUrl + "/android#" + (app.name === chatName ? "chat" : "screen"),
        name: app.name, softwareVersion: app.version, operatingSystem: "Android 10 or later",
        description: app.copy, applicationCategory: app.category, author, downloadUrl: siteUrl + app.url,
        image: siteUrl + "/icon-512.png", offers: { "@type": "Offer", price: 0, priceCurrency: "INR" },
      })),
    }} />
    <header className="maker-nav">
      <Link className="maker-brand" href="/"><span className="app-mark" aria-hidden="true"/>{appName}</Link>
      <Link href="/help">Help →</Link>
    </header>
    <ScreenUpdateNotice entry="downloads" />
    <article>
      <header className="download-title">
        <p className="maker-label">Android 10 or later</p>
        <h1>Muzamil Mir’s Android apps</h1>
        <p>Already have the screen sharing app? <a href="#update">Update Screen</a> without signing in. Keep your existing app installed.</p>
      </header>
      <div className="app-downloads">
        {downloads.map((app, index) =>
          <section className="download-card" key={app.url} id={index ? "screen" : "chat"}>
            {index === 0 ? <span className="app-mark" aria-hidden="true" /> :
              <svg width="54" height="54" viewBox="0 0 48 48" stroke="currentColor" strokeWidth="2" fill="none" aria-hidden="true">
                <rect x="4" y="6" width="37" height="26" rx="4" /><path d="M21 32v7m-10 0h15M17 23l5-5 5 5m-5-5v10" strokeLinecap="round" strokeLinejoin="round"/>
                <rect x="30" y="21" width="14" height="23" rx="3" fill="#e1efe9"/><path d="M35 40h4" strokeLinecap="round"/>
              </svg>}
            <h2>{app.name}</h2>
            <p>{app.copy}</p>
            <a className="apk-download" href={app.url} download>
              <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>
              </svg>
              {index ? "Download screen APK" : "Download chat APK"}
            </a>
            <small>Version {app.version} · {app.size} · Free download</small>
          </section>
        )}
      </div>
      <div className="android-web-option"><div><strong>Prefer the website?</strong>
        <p><Link href="/">Open {appName}</Link> in a browser or add the web app to your home screen.</p></div><WebInstall /></div>
      <section className="setup-guide">
        <h2>Install and sign in</h2>
        <ol>
          <li>On your phone, download the APK you need. These files come directly from this site, outside Google Play.</li>
          <li>Open the file in Downloads. Check the app name and choose Install or Update.</li>
          <li>Open {chatName} and sign in with your existing account. Keep a browser such as Chrome installed and connect to the internet. A browser bar may appear on some devices.</li>
        </ol>
        <p>{screenName} checks for new versions when you open it. You can also tap <strong>Check for updates</strong> before you start sharing.</p>
        <p>For screen sharing, follow the <Link href="/help#android">phone and laptop setup guide</Link>. Only the person sharing needs {screenName}.</p>
        <p>Built by <Link href={profilePath}>{author.name}</Link> in Bandipora, Kashmir.</p>
      </section>
    </article>
    <AppLinks />
  </main>;
}
