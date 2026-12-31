import { useEffect, useEffectEvent, useRef, useState } from "react";
import { parseScreenQr } from "@/lib/screen-devices";

export function ScreenQrScanner({ onCode, onClose }: {
  onCode: (pin: string) => void;
  onClose: (reason: string) => void;
}) {
  const preview = useRef<HTMLVideoElement>(null);
  const [hint, setHint] = useState("Opening camera…");
  const scanned = useEffectEvent(onCode);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const video = preview.current!;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    let camera: MediaStream | undefined;
    let timer: number | undefined;
    let stopped = false;
    const timeout = window.setTimeout(() => fail("Scan timed out. Try again or enter the code."), 90000);

    function stop() {
      stopped = true;
      window.clearTimeout(timeout);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      camera?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      canvas.width = 0;
    }
    function fail(reason: string) {
      if (stopped) return;
      stop();
      close(reason);
    }
    function hide() {
      if (document.hidden) fail("Camera stopped while you were away. Tap Scan QR to try again.");
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);

    async function start() {
      if (!context || !navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        return fail("Camera unavailable. Enter the 8-digit code instead.");
      }
      // Load the decoder only after Scan QR is selected. Frames stay in this component.
      const { default: decode } = await import("jsqr");
      if (stopped) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: "environment" } },
      });
      if (stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      camera = stream;
      stream.getVideoTracks()[0].onended = () => fail("Camera stopped. Try again or enter the code.");
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      setHint("Fit the whole QR code inside the frame");

      const read = () => {
        if (stopped) return;
        try {
          const { videoWidth: w, videoHeight: h } = video;
          const side = Math.min(w, h);
          if (side && video.readyState >= 2) {
            // Match the centered square visible in the viewfinder, even after rotation.
            const size = Math.min(side, 512);
            if (canvas.width !== size) canvas.width = canvas.height = size;
            context.drawImage(video, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
            const pixels = context.getImageData(0, 0, size, size);
            const result = decode(pixels.data, size, size, { inversionAttempts: "dontInvert" });
            if (result) {
              const pin = parseScreenQr(result.data);
              if (pin) {
                stop();
                scanned(pin);
                return;
              }
              setHint("Use the QR from Muzamil Mir’s Screen → Another device");
            }
          }
        } catch {
          return fail("Couldn’t read the camera. Enter the 8-digit code instead.");
        }
        timer = window.setTimeout(read, 170);
      };
      read();
    }
    void start().catch(error => fail(error?.name === "NotAllowedError"
      ? "Camera access is off. Allow it to scan or enter the 8-digit code."
      : "Couldn’t open the camera. Try again or enter the 8-digit code."));
    return stop;
  }, []);

  return <div className="qr-scanner">
    <div className="qr-viewfinder">
      <video ref={preview} muted playsInline disablePictureInPicture disableRemotePlayback aria-label="QR scanner camera" />
    </div>
    <span role="status">{hint}</span>
  </div>;
}
