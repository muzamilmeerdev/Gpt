"use client";

import { useEffect, useRef } from "react";
import { screenApk, screenName, screenVersion } from "@/lib/site";

type Entry = "home" | "pairing" | "downloads";
const reminder = "screen-update-" + screenVersion;
const oneDay = 24 * 60 * 60 * 1000;

// Older apps open Chrome without sending a version. A reminder is optional,
// and its preference never contains a device name or pairing code.
function shouldRemind(entry: Entry) {
  if (!/Android/i.test(navigator.userAgent)) return false;
  try {
    const choice = localStorage.getItem(reminder);
    if (choice === "done" || Number(choice) > Date.now()) return false;
    // Both Download and Not now used to set the same "seen" flag.
    return entry === "pairing" || !!choice ||
      !!localStorage.getItem("screen-update-3.12") ||
      !!localStorage.getItem("screen-update-3.11") ||
      !!localStorage.getItem("screen-update-3.10") ||
      !!localStorage.getItem("screen-update-3.9") ||
      !!localStorage.getItem("screen-update-3.8") ||
      !!localStorage.getItem("screen-update-3.7") ||
      !!localStorage.getItem("screen-update-3.6") ||
      !!localStorage.getItem("screen-update-3.5") ||
      !!localStorage.getItem("screen-update-3.4") ||
      !!localStorage.getItem("screen-update-3.3") ||
      localStorage.getItem("screen-migration-3.2") === "seen" ||
      localStorage.getItem("screen-migration-3.3") === "seen";
  } catch {
    return entry === "pairing";
  }
}

export function ScreenUpdateNotice({ entry }: { entry: Entry }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current!;
    if (entry === "downloads") {
      // An explicit update link works even after dismissing a reminder.
      function openLink() {
        if (location.hash === "#update" && !panel.open) panel.showModal();
        if (location.hash !== "#update" && panel.open) panel.close();
      }
      openLink();
      window.addEventListener("hashchange", openLink);
      return () => {
        window.removeEventListener("hashchange", openLink);
        panel.close();
      };
    }
    // Let the underlying Live dialog open first on Android deep links.
    const frame = requestAnimationFrame(() => {
      if (shouldRemind(entry)) panel.showModal();
    });
    return () => { cancelAnimationFrame(frame); panel.close(); };
  }, [entry]);

  function dismiss(done: boolean) {
    try {
      localStorage.setItem(reminder, done ? "done" : String(Date.now() + oneDay));
    } catch { /* A blocked preference must not prevent closing the dialog. */ }
    dialog.current?.close();
    if (entry === "downloads" && location.hash === "#update") {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
  }

  return <dialog className="tool-dialog screen-update" ref={dialog}
    aria-labelledby="screen-release" aria-describedby="screen-instructions"
    onCancel={event => { event.preventDefault(); event.stopPropagation(); dismiss(false); }}>
    <div className="screen-release-row">
      <span className="app-mark" aria-hidden="true" />
      <span>Android · Version {screenVersion}</span>
    </div>
    <h2 id="screen-release">Using the old Screen app?</h2>
    <p id="screen-instructions">Update <strong>{screenName}</strong> to share supported device audio with direct video. Enter the three digits on the website and tap Connect, or use a QR or Share link.</p>
    <p>Stop sharing first. Download the APK, open it on the sharing phone and tap <strong>Update</strong>.</p>
    <a href={screenApk} download className="primary-action" onClick={() => dismiss(true)}>Download update · 24 MB</a>
    <div className="screen-update-actions">
      <button type="button" onClick={() => dismiss(false)}>Not now</button>
      <button type="button" onClick={() => dismiss(true)}>Already updated</button>
    </div>
  </dialog>;
}
