import Link from "next/link";
import { appName, author, profilePath } from "@/lib/site";
import { AppLinks } from "./app-tools";

export function Guide({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="maker guide">
      <header className="maker-nav">
        <Link href="/" className="maker-brand"><span className="app-mark" aria-hidden="true" />{appName}</Link>
        <Link href="/">Back to chat →</Link>
      </header>
      <article>
        <h1>{title}</h1>
        {children}
        <footer>Built by <Link href={profilePath}>{author.name}</Link></footer>
      </article>
      <AppLinks />
    </main>
  );
}
