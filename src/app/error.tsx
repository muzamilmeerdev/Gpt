"use client";

export default function PageError({ retry }: { retry: () => void }) {
  return (
    <main className="app-state">
      <span className="app-mark" aria-hidden="true" />
      <strong>New GPT</strong>
      <h1>This page couldn’t load</h1>
      <p>Check your connection and try again.</p>
      <button className="primary-action" onClick={retry}>Try again</button>
    </main>
  );
}
