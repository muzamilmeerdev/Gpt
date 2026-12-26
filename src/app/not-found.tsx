import Link from "next/link";
import { appName } from "@/lib/site";

export default function NotFound() {
  return (
    <main className="app-state">
      <span className="app-mark" aria-hidden="true" />
      <strong>{appName} · 404</strong>
      <h1>Page not found</h1>
      <p>This link might be outdated or incomplete.</p>
      <Link href="/" className="primary-action">Back to {appName}</Link>
    </main>
  );
}
