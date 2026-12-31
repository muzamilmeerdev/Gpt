"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { appName, author, chatName, profilePath, siteUrl } from "@/lib/site";

type InstallEvent = Event & { prompt(): Promise<unknown> };
const Tools = createContext<{ install?: () => void; share: () => void }>({ share: () => {} });

export function AppTools({ children }: { children: React.ReactNode }) {
  const installEvent = useRef<InstallEvent | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [installed, setInstalled] = useState(false);
  const [offline, setOffline] = useState(false);
  const [panel, setPanel] = useState<"install" | "share" | "copied">("install");

  useEffect(() => {
    const connected = () => setOffline(!navigator.onLine);
    const saved = () => { installEvent.current = null; setInstalled(true); };
    const ready = (event: Event) => {
      event.preventDefault();
      installEvent.current = event as InstallEvent;
    };
    connected();
    if (matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone)) saved();
    window.addEventListener("online", connected);
    window.addEventListener("offline", connected);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", saved);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Private browsing can disable service workers. Online chat still works.
      });
    }
    return () => {
      window.removeEventListener("online", connected);
      window.removeEventListener("offline", connected);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", saved);
    };
  }, []);

  function show(mode: typeof panel) {
    setPanel(mode);
    dialog.current?.showModal();
  }

  async function install() {
    const event = installEvent.current;
    installEvent.current = null;
    if (event) {
      try { await event.prompt(); return; } catch { /* Use the manual steps below. */ }
    }
    show("install");
  }

  async function share() {
    // Only share the public home address, never the chat, URL fragment or account.
    if (navigator.share) {
      try {
        await navigator.share({ title: appName, url: siteUrl + "/" });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(siteUrl + "/");
      show("copied");
    } catch {
      show("share");
    }
  }

  return (
    <Tools.Provider value={{ install: installed ? undefined : install, share }}>
      {children}
      {offline && <p role="status" className="offline-notice">You’re offline. Reconnect to send messages.</p>}
      <dialog className="tool-dialog" ref={dialog} aria-labelledby="tool-title">
        <span className="app-mark" aria-hidden="true" />
        {panel === "install" ? (
          <>
            <h2 id="tool-title">Install {appName}</h2>
            <p><strong>iPhone or iPad</strong> — Open this site in Safari, tap Share, then Add to Home Screen.</p>
            <p><strong>Android</strong> — In Chrome’s menu, look for Install and create shortcut or Add to Home screen. Choose Install. You can also <a className="apk-route" href="/android">download the {chatName} APK</a>.</p>
            <p><strong>Computer</strong> — Look for the install icon in Chrome or Edge’s address bar. If it’s unavailable, bookmark this page.</p>
          </>
        ) : (
          <>
            <h2 id="tool-title">{panel === "copied" ? "App link copied" : `Share ${appName}`}</h2>
            <p>This link opens the app. Your conversations stay private.</p>
            <input readOnly aria-label="Public link" onFocus={(event) => event.currentTarget.select()} value={siteUrl + "/"} />
          </>
        )}
        <form method="dialog"><button className="primary-action">Done</button></form>
      </dialog>
    </Tools.Provider>
  );
}

export function WebInstall() {
  const { install } = useContext(Tools);
  if (!install) return <span className="installed-label">Web app installed</span>;
  return <button type="button" className="web-install" onClick={install}>Install web app</button>;
}

export function AppLinks({ fromChat = false }: { fromChat?: boolean }) {
  const { install, share } = useContext(Tools);
  const target = fromChat ? "_blank" : undefined;
  return (
    <nav className="app-links" aria-label="App links">
      <Link href="/help" target={target} rel="noopener">Help</Link>
      <Link href="/android" target={target} rel="noopener">Android APK</Link>
      <Link href="/privacy" target={target} rel="noopener">Privacy</Link>
      <button type="button" onClick={share}>Share app</button>
      {install && <button type="button" className="install-action" onClick={install}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
        </svg>Install
      </button>}
    </nav>
  );
}

export function Credit() {
  return <p className="creator-credit">Built by <Link href={profilePath} target="_blank" rel="noopener">{author.name}</Link></p>;
}
