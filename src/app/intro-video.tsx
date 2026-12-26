"use client";

import { useEffect, useRef, useState } from "react";

export function IntroVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const element = video.current;
    if (!element || unavailable) return;
    element.muted = true;
    let visible = false;
    let interacted = false;
    const sync = () => {
      if (visible && !document.hidden) {
        void element.play().catch((error) => {
          // Keep the animation playing if the browser blocks audible playback.
          if (error.name === "NotAllowedError" && element.isConnected && !element.muted) {
            element.muted = true;
            sync();
          }
        });
      } else {
        element.pause();
      }
    };
    const handleClick = (event: MouseEvent) => {
      if (!visible || document.hidden || !event.isTrusted) return;
      const target = event.target;
      if (!(target instanceof Element) || target.closest("a")) return;
      // The first click unlocks sound. Only taps on the intro toggle it after that.
      if (!interacted || target.closest(".login-intro")) {
        element.muted = !element.muted;
        interacted = true;
        sync();
      } else if (element.paused) {
        sync();
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") element.muted = true;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("click", handleClick);
      document.removeEventListener("keydown", handleKey);
      element.pause();
    };
  }, [unavailable]);

  return (
    <div className="intro-screen" aria-hidden="true">
      {!unavailable && (
        <video
          ref={video}
          autoPlay muted loop playsInline disablePictureInPicture disableRemotePlayback
          poster="/ai-hologram.webp"
          width="720" height="1040"
          onError={() => setUnavailable(true)}
        >
          <source src="/ai-hologram.webm" type="video/webm" media="(max-width: 800px)" />
          <source src="/ai-hologram.mp4" type="video/mp4" />
          <source src="/ai-hologram.webm" type="video/webm" />
        </video>
      )}
    </div>
  );
}
