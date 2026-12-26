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
    const sync = () => {
      if (visible && !document.hidden) {
        // Some mobile browsers require a first interaction even for silent video.
        void element.play().catch((error) => {
          if (error.name === "NotAllowedError" && element.isConnected) {
            document.addEventListener("click", sync, { once: true });
          }
        });
      } else {
        element.pause();
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("click", sync);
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
          width="720" height="1280"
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
