"use client";

import { useEffect, useRef, useState } from "react";

export function IntroVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const manualPlay = useRef<boolean | null>(null);

  function togglePlayback() {
    const element = video.current;
    if (!element) return;
    manualPlay.current = element.paused;
    if (element.paused) void element.play().catch(() => setPlaying(false));
    else element.pause();
  }

  useEffect(() => {
    const element = video.current;
    if (!element || unavailable) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const sync = () => {
      if (visible && !document.hidden && (manualPlay.current ?? !motion.matches)) {
        // If the browser blocks autoplay, the poster and play control stay visible.
        void element.play().catch(() => setPlaying(false));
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
    motion.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
      element.pause();
    };
  }, [unavailable]);

  return (
    <>
      <div className="intro-screen" aria-hidden="true">
        {!unavailable && (
          <video
            ref={video}
            muted loop playsInline disablePictureInPicture
            preload="none" poster="/ai-hologram.webp"
            width="720" height="1280"
            onPlaying={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onError={() => setUnavailable(true)}
          >
            <source src="/ai-hologram.webm" type="video/webm" media="(max-width: 800px)" />
            <source src="/ai-hologram.mp4" type="video/mp4" />
            <source src="/ai-hologram.webm" type="video/webm" />
          </video>
        )}
      </div>
      {!unavailable && (
        <button type="button" className="intro-playback" aria-label={playing ? "Pause video" : "Play video"}
          onClick={togglePlayback}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            <path d={playing ? "M5 4h5v16H5zm9 0h5v16h-5z" : "M6 3v18l15-9z"} />
          </svg>
        </button>
      )}
    </>
  );
}
