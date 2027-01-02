"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AUTO_DURATION, AUTO_LIMIT, SAMPLE_HEIGHT, SAMPLE_WIDTH, ScreenMonitor } from "@/lib/screen-monitor";
import { languages, LIVE_FRAME_LIMIT, type Language, type LiveStep } from "@/lib/live-guide";
import { speechRecognition, type Recognition } from "./speech";
import { connectPhone, enablePhoneVoice, type PhoneSession } from "@/lib/android-screen";
import { connectRemote, type ViewerCheck } from "@/lib/remote-screen";
import { deviceAudio, type DeviceAudio } from "@/lib/device-audio";
import { findScreen } from "@/lib/find-screen";
import { screenInvite, type ScreenDevice } from "@/lib/screen-devices";
import { screenApk, screenName, screenVersion } from "@/lib/site";
import { readScreenQr, ScreenQrScanner } from "./screen-qr-scanner";
import { ScreenUpdateNotice } from "./screen-update";

export function ScreenIcon() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3.5" width="20" height="14" rx="2.5" /><path d="M8 21h8m-4-3v3M8.5 11 12 7.5l3.5 3.5M12 8v6" />
  </svg>;
}

// Draw only pixels from the selected source. No tab names, original file metadata or audio.
function drawFrame(canvas: HTMLCanvasElement, source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap) {
  const w = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const h = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!w || !h) throw new Error("Wait for the preview to appear, then try again.");
  const scale = Math.min(1, 1600 / Math.max(w, h));
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser could not prepare the image.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.width / canvas.height;
}

function sample(source: HTMLCanvasElement | HTMLVideoElement) {
  const thumbnail = document.createElement("canvas");
  thumbnail.width = SAMPLE_WIDTH;
  thumbnail.height = SAMPLE_HEIGHT;
  const ctx = thumbnail.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Can’t check for screen changes.");
  ctx.drawImage(source, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  return ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT).data;
}

async function encodeFrame(canvas: HTMLCanvasElement) {
  for (const quality of [0.88, 0.67]) {
    const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (jpeg && jpeg.size <= LIVE_FRAME_LIMIT) return jpeg;
  }
  throw new Error("Try a smaller screenshot or window.");
}

function NumberButtons({ digits, selected = "", pick }: {
  digits: string; selected?: string; pick: (digit: string) => void;
}) {
  return <div className="number-options" role="group" aria-label="Choose one number" dir="ltr">
    {digits.split("").map(digit =>
      <button type="button" key={digit} aria-pressed={selected === digit}
        disabled={!!selected} onClick={() => pick(digit)}>{digit}</button>
    )}
  </div>;
}

type SelectPhone = (device: ScreenDevice, digit?: string) => void;

function NumberEntry({ select }: { select: (digits: string, digit: string) => void }) {
  const [digits, setDigits] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const complete = digits.length === 3 && new Set(digits).size === 3;
  return <div className="phone-check number-check">
    <span>{complete ? "Ready to connect" : "Enter the phone’s 3 numbers"}</span>
    {complete ? <>
      <NumberButtons digits={digits} pick={digit => select(digits, digit)} />
      <button type="button" className="live-primary" onClick={() => select(digits, "")}>Connect</button>
      <p>Tap Connect to find the phone, then pick one number.</p>
      <button type="button" className="phone-back" onClick={() => {
        setDigits(""); requestAnimationFrame(() => field.current?.focus());
      }}>Change numbers</button>
    </> : <>
      <label className="number-options number-entry" dir="ltr">
        {[0,1,2].map(i => <span key={i} aria-hidden="true" data-next={i === digits.length}>{digits[i] ?? "–"}</span>)}
        <input aria-label="Phone’s 3 numbers" ref={field} type="text" inputMode="numeric"
          autoComplete="off" value={digits} onChange={event => {
            const value = event.target.value.replace(/\D/g, "").slice(0, 3);
            setDigits(value);
            if (value.length === 3 && new Set(value).size < 3) event.target.select();
          }} />
      </label>
      <button type="button" className="live-primary" disabled>Connect</button>
      {digits.length === 3 ? <p role="alert">Use three different digits in the order shown.</p>
        : <p>Tap <b>Connect screen</b> in the Screen app. Type the numbers below the QR from left to right.</p>}
    </>}
  </div>;
}

function NumberInvite({ device, select }: { device: ScreenDevice; select: SelectPhone }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const remaining = (screenInvite(device.pin)?.expiresAt ?? 0) - Date.now();
    const timer = window.setTimeout(() => setExpired(true), Math.min(120000, Math.max(0, remaining)));
    return () => clearTimeout(timer);
  }, [device.pin]);
  if (expired) return <p className="live-error" role="alert">Invitation expired. Ask the phone owner to start again.</p>;
  return <div className="phone-check number-check">
    <span>{device.name}</span>
    <NumberButtons digits={device.digits} pick={digit => select(device, digit)} />
    <p>Pick one number and tell the phone owner which one to tap.</p>
  </div>;
}

export function LiveGuide({ onDismiss, voiceLink = "", viewerLink = null, connectOnly = false }: {
  onDismiss: () => void; voiceLink?: string; viewerLink?: ScreenDevice | null; connectOnly?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const liveView = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const phonePreview = useRef<HTMLCanvasElement>(null);
  const phone = useRef<PhoneSession | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const qrFile = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const pending = useRef<AbortController | null>(null);
  const monitor = useRef(new ScreenMonitor());
  const autoRequest = useRef(false);
  const autoUntil = useRef(0);
  const session = useRef(0);
  const microphone = useRef<Recognition | null>(null);
  const voice = useRef<SpeechSynthesisUtterance | null>(null);
  const [source, setSource] = useState<"screen" | "android" | "image" | null>(null);
  const [androidSetup, setAndroidSetup] = useState(connectOnly || !!voiceLink);
  const [phoneMode, setPhoneMode] = useState<"local" | "remote" | "voice">(voiceLink ? "voice" : "remote");
  const [comparison, setComparison] = useState<ViewerCheck | null>(null);
  const [waitingForScreen, setWaitingForScreen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [audio, setAudio] = useState<DeviceAudio | null>(null);
  const [deviceName, setDeviceName] = useState("");
  const [invitation, setInvitation] = useState(viewerLink);
  const [pairCode, setPairCode] = useState(voiceLink);
  const [scanning, setScanning] = useState(false);
  const [readingQr, setReadingQr] = useState(false);
  const viewing = source === "android" && phoneMode === "remote";
  const sharing = source === "screen" || source === "android";
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(false);
  const [remaining, setRemaining] = useState(AUTO_LIMIT);
  const [autoStatus, setAutoStatus] = useState("");
  const [speakSteps, setSpeakSteps] = useState(false);
  const [language, setLanguage] = useState<Language>("English");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [question, setQuestion] = useState("");
  const [step, setStep] = useState<LiveStep | null>(null);
  const [error, setError] = useState("");
  const [ratio, setRatio] = useState(1);
  const [showFrame, setShowFrame] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const [context, setContext] = useState({ goal: "", previous: "", count: 0 });
  const canShare = typeof navigator.mediaDevices?.getDisplayMedia === "function" && window.isSecureContext;
  const dictation = speechRecognition();

  const release = useCallback(() => {
    session.current++;
    if (liveView.current && document.fullscreenElement === liveView.current) {
      void document.exitFullscreen().catch(() => {});
    }
    pending.current?.abort();
    pending.current = null;
    monitor.current = new ScreenMonitor();
    autoRequest.current = false;
    autoUntil.current = 0;
    phone.current?.stop();
    phone.current = null;
    const mic = microphone.current;
    microphone.current = null;
    mic?.abort();
    if (voice.current) { voice.current = null; window.speechSynthesis.cancel(); }
    const current = stream.current;
    stream.current = null;
    current?.getTracks().forEach(track => track.stop());
    if (video.current) video.current.srcObject = null;
    if (canvas.current) canvas.current.width = 0;
  }, []);

  const reset = useCallback(() => {
    release();
    setSource(null);
    setAndroidSetup(connectOnly);
    setPhoneMode("remote");
    setScanning(false);
    setReadingQr(false);
    setComparison(null);
    setWaitingForScreen(false);
    setFullscreen(false);
    setVoiceEnabled(false);
    setStreaming(false);
    setDeviceName("");
    setInvitation(null);
    setPairCode("");
    setAuto(false);
    setRemaining(AUTO_LIMIT);
    setAutoStatus("");
    setSpeakSteps(false);
    setBusy(false);
    setChoosing(false);
    setListening(false);
    setSpeaking(false);
    setShowFrame(false);
    setEnlarged(false);
    setStep(null);
    setError("");
    setQuestion("");
    setContext({ goal: "", previous: "", count: 0 });
  }, [connectOnly, release]);

  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    const updateFullscreen = () => setFullscreen(!!liveView.current && document.fullscreenElement === liveView.current);
    document.addEventListener("fullscreenchange", updateFullscreen);
    window.addEventListener("pagehide", reset);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreen);
      window.removeEventListener("pagehide", reset);
      release();
      panel.close();
    };
  }, [release, reset]);

  function toggleFullscreen() {
    const view = liveView.current;
    if (!view) return;
    if (document.fullscreenElement === view) void document.exitFullscreen().catch(() => {});
    else void view.requestFullscreen().catch(() => setEnlarged(true));
  }

  async function openQrImage(file: File) {
    const id = session.current;
    setError("");
    setReadingQr(true);
    try {
      const code = await readScreenQr(file);
      if (id === session.current) pairAndroid(code);
    } catch (problem) {
      if (id === session.current) setError(problem instanceof Error ? problem.message : "Couldn’t read that QR.");
    } finally {
      if (id === session.current) setReadingQr(false);
    }
  }

  function selectPhone(device: ScreenDevice, digit?: string) {
    setDeviceName(device.name);
    pairAndroid(device.pin, device.digits && digit ? { digits: device.digits, digit } : undefined);
  }

  function pairAndroid(code = pairCode, initialPick?: { digits: string; digit: string }) {
    if (choosing || source || phone.current) return;
    const manual = phoneMode === "remote" && !code && !!initialPick;
    const invite = screenInvite(code);
    if (!manual && (!invite || (phoneMode !== "remote" && invite.fingerprint))) return;
    setScanning(false);
    if (invite?.expiresAt && invite.expiresAt <= Date.now()) {
      setError("This invitation expired. Ask the phone owner to tap Connect screen again.");
      return;
    }
    const id = session.current;
    setError("");
    setChoosing(true);
    setPairCode("");
    const ready = () => {
      if (id !== session.current) return;
      setWaitingForScreen(false);
      setChoosing(false);
      setSource("android");
      setAndroidSetup(false);
      if (phoneMode === "remote") setEnlarged(true);
    };
    const fail = (reason: string) => {
      if (id !== session.current) return;
      reset();
      setPhoneMode(phoneMode);
      setAndroidSetup(true);
      setError(reason);
    };
    if (phoneMode === "voice") {
      const request = new AbortController();
      pending.current = request;
      void enablePhoneVoice(pairCode, request.signal).then(() => {
        if (id !== session.current) return;
        pending.current = null;
        setChoosing(false);
        setVoiceEnabled(true);
      }).catch(() => fail(`Open Voice assistant in ${screenName} on this phone. Check your code and allow local access.`));
    } else if (phoneMode === "remote") {
      if (initialPick?.digit) setComparison({ number: "", digits: initialPick.digits, selected: initialPick.digit, confirmed: false, pick: () => {} });
      const connect = (target: NonNullable<typeof invite>) => {
        if (id !== session.current) return;
        pending.current = null;
        phone.current = connectRemote(target, phonePreview.current!, setComparison, ready, fail, video.current!, setStreaming,
          () => { if (id === session.current) setWaitingForScreen(true); }, initialPick,
          (channel, listen) => deviceAudio(channel, listen, setAudio));
      };
      if (invite) connect(invite);
      else if (initialPick) {
        const request = new AbortController();
        pending.current = request;
        void findScreen(initialPick.digits, request.signal).then(connect).catch(problem => {
          fail(problem instanceof Error && problem.name === "Error" ? problem.message : "Phone search failed. Try again or scan the QR.");
        });
      }
    } else phone.current = connectPhone(pairCode, phonePreview.current!, ready, fail);
  }

  function preview() {
    if (source === "android") return phone.current?.fresh() ? phonePreview.current : null;
    const track = stream.current?.getVideoTracks()[0];
    return track && !track.muted && track.readyState === "live" && video.current && video.current.readyState >= 2 ? video.current : null;
  }

  async function share() {
    if (!canShare || choosing || stream.current) return;
    const id = session.current;
    setError("");
    setChoosing(true);
    try {
      const options = {
        video: { frameRate: { ideal: 4, max: 8 } },
        audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "exclude",
      };
      const capture = await navigator.mediaDevices.getDisplayMedia(options);
      if (id !== session.current) {
        capture.getTracks().forEach(track => track.stop());
        return;
      }
      stream.current = capture;
      const track = capture.getVideoTracks()[0];
      if (!track || track.readyState !== "live") throw new Error();
      track.addEventListener("ended", () => {
        if (stream.current === capture) reset();
      }, { once: true });
      const player = video.current!;
      player.srcObject = capture;
      setSource("screen");
      await player.play();
    } catch (e) {
      if (id !== session.current) return;
      reset();
      setError(e instanceof DOMException && e.name === "NotAllowedError"
        ? "Sharing was cancelled or blocked. Try again or choose a screenshot."
        : "Couldn’t start screen sharing. Try a screenshot instead.");
    } finally {
      if (id === session.current) setChoosing(false);
    }
  }

  async function chooseScreenshot(file?: File) {
    if (!file || busy || choosing || stream.current) return;
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError("Choose a PNG, JPG or WebP screenshot up to 10 MB.");
      return;
    }
    const id = session.current;
    setChoosing(true);
    try {
      const image = await createImageBitmap(file);
      try {
        if (id !== session.current) return;
        setRatio(drawFrame(canvas.current!, image));
        setShowFrame(true);
        setStep(null);
        setSource("image");
      } finally { image.close(); }
    } catch {
      if (id === session.current) setError("Couldn’t open that screenshot. Please choose a different image.");
    } finally {
      if (id === session.current) setChoosing(false);
    }
  }

  function stopReading() {
    if (!voice.current) return;
    voice.current = null;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function readStep(answer: LiveStep | null = step) {
    if (voice.current) return stopReading();
    if (!answer) return;
    const speech = new SpeechSynthesisUtterance(answer.instruction);
    speech.lang = languages[language];
    speech.onend = speech.onerror = () => {
      if (voice.current === speech) { voice.current = null; setSpeaking(false); }
    };
    voice.current = speech;
    setSpeaking(true);
    window.speechSynthesis.speak(speech);
  }

  function dictate() {
    if (microphone.current) { microphone.current.stop(); return; }
    if (!dictation) return;
    stopReading();
    setError("");
    const mic = new dictation();
    mic.lang = languages[language];
    mic.interimResults = false;
    mic.onresult = (event) => {
      if (microphone.current === mic) setQuestion((text) => (text + " " + event.results[0][0].transcript).trim().slice(0, 800));
    };
    mic.onerror = () => {
      if (microphone.current === mic) setError("Voice input wasn’t available. Type your question or allow microphone access.");
    };
    mic.onend = () => {
      if (microphone.current === mic) { microphone.current = null; setListening(false); }
    };
    microphone.current = mic;
    try { mic.start(); setListening(true); }
    catch { microphone.current = null; setError("Couldn’t start voice input. You can type instead."); }
  }

  function toggleAuto() {
    if (auto) {
      if (autoRequest.current) pending.current?.abort();
      setAutoStatus("");
      setAuto(false);
      return;
    }
    autoUntil.current = Date.now() + AUTO_DURATION;
    setShowFrame(false);
    setRemaining(AUTO_LIMIT);
    setAutoStatus("");
    setAuto(true);
  }

  async function ask(next = false, automatic = false) {
    const text = next ? "Check this new frame and guide me through the next step." : question.trim();
    if (!text || !source || choosing || pending.current || microphone.current) return;
    setBusy(true);
    setError("");
    setStep(null);
    autoRequest.current = automatic;
    stopReading();
    const request = new AbortController();
    pending.current = request;
    try {
      const snapshot = canvas.current!;
      let baseline: Uint8ClampedArray | undefined;
      if (sharing) {
        const current = preview();
        if (!current) {
          throw new Error("Preview paused. Return to the shared window and try again.");
        }
        // Use the same source for change detection and the baseline.
        baseline = sample(current);
        setRatio(drawFrame(snapshot, current));
      }
      setShowFrame(source === "image");
      const frame = await encodeFrame(snapshot);
      if (request.signal.aborted) return;
      if (baseline) monitor.current.submitted(baseline, Date.now());
      if (automatic) setRemaining(remaining - 1);
      const form = new FormData();
      form.set("frame", frame, "screen.jpg");
      form.set("question", text);
      form.set("language", language);
      form.set("goal", context.goal);
      form.set("previous", context.previous);
      const response = await fetch("/api/live", {
        method: "POST", headers: { "X-Zilmivo-Live": "1" },
        body: form, signal: request.signal, cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (request.signal.aborted) return;
      if (!response.ok || !data?.instruction) throw new Error(data?.error || "No answer came back. Try again.");
      setStep(data);
      setContext({ goal: context.goal || text, previous: data.instruction, count: context.count + 1 });
      if (speakSteps) readStep(data);
      if (automatic && remaining === 1) {
        setAuto(false);
        setAutoStatus("Auto guide finished. Switch it on again to continue.");
      }
      if (!next) setQuestion("");
    } catch (e) {
      if (!request.signal.aborted) {
        setAuto(false);
        setAutoStatus("");
        setError(e instanceof Error ? e.message : "Unable to check the screen.");
      }
    } finally {
      if (pending.current === request) { pending.current = null; autoRequest.current = false; setBusy(false); }
    }
  }

  const checkScreen = useEffectEvent(() => {
    if (!auto || !sharing) return;
    if (Date.now() >= autoUntil.current) {
      setAuto(false);
      setAutoStatus("Auto guide paused after 5 minutes. Turn it on again to continue.");
      return;
    }
    if (!context.count || pending.current || listening || speaking || question.trim() || showFrame) return;
    const current = preview();
    if (!current) {
      setAutoStatus("Preview paused. Waiting for the shared screen.");
      return;
    }
    try {
      const state = monitor.current.check(sample(current), Date.now());
      setAutoStatus(state === "waiting" ? "Screen changed. Waiting for the next check." : "");
      if (state === "ready") void ask(true, true);
    } catch {
      setAuto(false);
      setAutoStatus("Auto guide paused. Try asking manually.");
    }
  });

  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(checkScreen, 1500);
    return () => window.clearInterval(timer);
  }, [auto]);

  const pairing = !source && androidSetup && phoneMode === "remote" && !scanning;
  return (
    <dialog ref={dialog} className={`live-dialog${enlarged ? " expanded" : ""}${pairing ? " pairing" : ""}`} aria-labelledby="live-title"
      onCancel={(event) => { event.preventDefault(); if (scanning) setScanning(false); else if (enlarged) setEnlarged(false); else onDismiss(); }}>
      <header className="live-header">
        <span className="app-mark" aria-hidden="true" />
        <h2 id="live-title">{screenName}</h2>
        {source && <button className="live-stop" onClick={reset}>
          {viewing ? "Disconnect" : sharing ? "Stop sharing" : "Clear session"}
        </button>}
        <button className="icon-button" aria-label={`Close ${screenName}`} onClick={onDismiss}>×</button>
      </header>

      <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp"
        onChange={(event) => { void chooseScreenshot(event.target.files?.[0]); event.target.value = ""; }} />
      <div className="live-layout">
        <div ref={liveView} className="live-view">
          <div className="live-stage">
            {scanning && <ScreenQrScanner
              onCode={pin => { if (scanning && phoneMode === "remote") pairAndroid(pin); }}
              onClose={reason => { setScanning(false); setError(reason); }} />}
            {!source && !scanning && <div className="live-demo" aria-hidden="true">
              <div className="demo-dots"><i /><i /><i /></div>
              <div className="demo-body">
                <div><i /><i /><i /></div>
                <div><span className="app-mark" /><i /><i /><i /></div>
              </div>
              <span className="demo-focus" />
              <svg width="56" height="56" viewBox="0 0 48 48" fill="#7acafa" stroke="white" strokeWidth="1.8" strokeLinejoin="round">
                <path d="M7 5 40 20 26 24 19 39Z" />
              </svg>
            </div>}
            <video ref={video} hidden={(source !== "screen" && !streaming) || showFrame} autoPlay muted playsInline
              disablePictureInPicture disableRemotePlayback aria-label="Live screen video" />
            <canvas className="phone-preview" ref={phonePreview} hidden={source !== "android" || showFrame || streaming} aria-label="Live Android screen" />
            <div className="live-still" hidden={!source || !showFrame} style={{ width: `min(100%, ${ratio * 100}cqh)` }}>
              <canvas ref={canvas} aria-label="Selected frame" />
              {step?.target && <span aria-hidden="true" className="live-pin"
                style={{ left: (step.target.x / 10) + "%", top: (step.target.y / 10) + "%" }} />}
            </div>
          </div>
          {source && <div className="live-toolbar">
            <span role="status" className={sharing && !showFrame ? "live-badge" : ""}>{viewing ? (streaming ? "Live video · P2P" : "Preview · Relay") + (deviceName ? " · " + deviceName : "") : source === "image" ? "Screenshot" : showFrame ? "Last frame" : source === "android" ? "Android" : "Live preview"}</span>
            {viewing && streaming && audio && <button type="button" onClick={audio.toggle}
              disabled={audio.state === "unavailable"} aria-pressed={audio.state === "playing"}>
              {audio.state === "playing" ? "Mute" : audio.state === "retry" ? "Retry audio" : audio.state === "unavailable" ? "Audio unavailable" : "Hear audio"}
            </button>}
            {sharing && (step || showFrame) &&
              <button onClick={() => setShowFrame(!showFrame)}>{showFrame ? "Live view" : step?.target ? "Show marker" : "Last frame"}</button>}
            {source === "image" && <button disabled={busy || choosing} onClick={() => picker.current?.click()}>Replace</button>}
            {viewing && document.fullscreenEnabled && <button type="button" onClick={toggleFullscreen}
              aria-label={fullscreen ? "Exit full screen" : "Full screen"} title={fullscreen ? "Exit full screen" : "Full screen"}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={fullscreen ? "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6" : "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"} />
              </svg>
            </button>}
            {fullscreen ? <button className="live-stop" onClick={reset}>Disconnect</button>
              : <button onClick={() => setEnlarged(!enlarged)}>{enlarged ? "Back" : "Enlarge"}</button>}
          </div>}
        </div>

        {!source ? (
          <section className={androidSetup ? "live-intro phone-setup" : "live-intro"}>
            {(androidSetup && phoneMode !== "remote") && !voiceEnabled && !choosing && !scanning && <ScreenUpdateNotice entry="pairing" />}
            {voiceEnabled ? <>
              <h3>Voice is ready</h3>
              <p>Switch to the app you want help with. Pull down the {screenName} notification and tap <strong>Ask</strong>. Close the notification shade and speak.</p>
              <p>You can leave Chrome in Recents. Tap <strong>Pause voice</strong> to stop listening or <strong>Stop sharing</strong> to end the session.</p>
              <button className="live-primary" onClick={onDismiss}>Done</button>
            </> : androidSetup ? <>
              <h3>{phoneMode === "remote" ? "Connect another device" : phoneMode === "voice" ? "Voice assistant" : "This phone"}</h3>
              {error && <p className="live-error" role="alert">{error}</p>}
              {phoneMode === "remote" && !scanning && !waitingForScreen && <ol className="pair-progress" aria-label="Connection steps">
                <li aria-current={!comparison ? "step" : undefined}>Connect</li>
                <li aria-current={comparison && !comparison.selected ? "step" : undefined}>Pick a number</li>
                <li aria-current={comparison?.selected ? "step" : undefined}>Confirm on phone</li>
              </ol>}
              {scanning ? <>
                <p>Point the camera at the QR in <strong>{screenName}</strong> on the sharing phone. Scanning happens on this device.</p>
                <button className="live-secondary" onClick={() => setScanning(false)}>Stop camera</button>
              </> : waitingForScreen ? <div className="phone-check" role="status">
                <span>Viewer approved</span>
                <p>On the sharing phone, switch to the app you selected. Waiting for the first image…</p>
              </div> : comparison ? <div className="phone-check number-check">
                <span>{comparison.selected ? "Waiting for the phone" : "Phone found · Pick a number"}</span>
                <NumberButtons digits={comparison.digits} selected={comparison.selected} pick={comparison.pick} />
                {comparison.words && <p className="number-words">Check both screens say <b>{comparison.words}</b>. If different, cancel.</p>}
                <p role="status">{comparison.confirmed
                  ? <>Tell the phone owner to tap <b>{comparison.selected}</b> to share their screen.</>
                  : comparison.selected ? "Sending your choice…" : "Choose one number and tell the phone owner which one to tap."}</p>
                {comparison.number && <details><summary>Verify older Screen app</summary>Compare with the phone before approving. <b dir="ltr">{comparison.number}</b></details>}
              </div> : <>
                {phoneMode === "remote" ? <>
                  {!choosing && <>
                    {!readingQr && (invitation
                      ? <NumberInvite device={invitation} select={selectPhone} />
                      : <NumberEntry select={(digits, digit) => pairAndroid("", { digits, digit })} />)}
                    <div className="qr-alternative">Or use a QR</div>
                    <button className="live-primary" disabled={readingQr} onClick={() => {
                      setError(""); setScanning(true); dialog.current?.scrollTo(0, 0);
                    }}>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
                        <path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 7h3v3H7zm7 0h3v3h-3zM7 14h3v3H7zm7 0v3h3m0-3h.1"/>
                      </svg>
                      Scan QR
                    </button>
                    <input type="file" hidden ref={qrFile} accept="image/png,image/jpeg,image/webp" aria-label="QR image"
                      onChange={event => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (file) void openQrImage(file);
                      }} />
                    <button className="live-secondary" disabled={readingQr} onClick={() => qrFile.current?.click()}>
                      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 16V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>
                      </svg>
                      {readingQr ? "Reading QR…" : "Upload QR"}
                    </button>
                    <p className="qr-help">Valid for 2 minutes. The QR image stays on this device.</p>
                  </>}
                </>
                  : <p>Open {screenName} and choose <strong>⋮ → {phoneMode === "voice" ? "Voice assistant" : "Chrome on this phone"}</strong>. Copy the code here and allow local access if asked.</p>}
              </>}
              {phoneMode === "remote" ? choosing && <button className="live-secondary" onClick={reset}>Cancel</button>
                : <form className="phone-pair" onSubmit={event => { event.preventDefault(); pairAndroid(); }}>
                <input aria-label="8-digit pairing code" autoComplete="off" type="text" inputMode="numeric" placeholder="8-digit code"
                  value={pairCode} disabled={choosing} maxLength={9} onChange={event => setPairCode(event.target.value.replace(/\D/g, "").slice(0, 8))} />
                {choosing ? <button className="live-secondary" type="button" onClick={reset}>Cancel</button>
                  : <button className="live-primary" type="submit" disabled={pairCode.length !== 8}>{phoneMode === "voice" ? "Enable voice" : "Connect"}</button>}
              </form>}
              {!choosing && !scanning && <p className="phone-steps">{phoneMode === "remote"
                ? <>For number matching, install <a href={screenApk} download>Screen {screenVersion}</a> on the sharing phone.</>
                : <><a href={screenApk} download>Download {screenName} {screenVersion}</a> on the sharing phone.</>}</p>}
              {choosing ? !comparison && !waitingForScreen && <p role="status">{phoneMode === "remote"
                ? "Finding the phone… Keep Screen open on the sharing phone." : `Waiting for ${screenName}…`}</p> :
                !connectOnly && !scanning && !readingQr && <button className="phone-back" onClick={reset}>← Back to sharing options</button>}
            </> : <>
              <h3>Get help with what you see</h3>
              <p>{canShare ? "Share a tab or window and ask how to do something." : `On Android, connect the ${screenName} app for live help. You can also choose a screenshot on any device.`}</p>
              <div className="live-choices">
                <button className="live-primary" disabled={choosing}
                  onClick={() => { setError(""); setPhoneMode("remote"); setAndroidSetup(true); }}><ScreenIcon />Connect another device</button>
                {canShare && <button className="live-primary" disabled={choosing} onClick={() => void share()}>
                  <ScreenIcon />{choosing ? "Opening…" : "Share screen"}
                </button>}
                <button className="live-secondary" disabled={choosing} onClick={() => picker.current?.click()}>Choose screenshot</button>
                {!canShare && <div className="phone-tools">
                  <button className="live-secondary" disabled={choosing} onClick={() => { setError(""); setPhoneMode("voice"); setAndroidSetup(true); }}>Voice assistant</button>
                  <button className="live-secondary" disabled={choosing} onClick={() => { setError(""); setPhoneMode("local"); setAndroidSetup(true); }}>This phone</button>
                </div>}
              </div>
            </>}
            {!androidSetup && error && <p className="live-error" role="alert">{error}</p>}
            <p className="live-note">{voiceEnabled || (androidSetup && phoneMode === "voice") ? `When you ask, Android handles speech and ${screenName} sends a screen image and your words to Groq.` : (androidSetup && phoneMode === "remote") ? "View only. Connect with someone you trust. Direct video can reveal your IP address to the other device." : "Questions and Auto guide send images and context to Groq. Hide sensitive details before sharing."}</p>
          </section>
        ) : viewing ? (
          <section className="live-guide">
            <h3>Viewing Android screen</h3>
            <p>{streaming ? "Video is coming directly from the phone." : "The slower relay preview has no audio. For direct video, try the same Wi-Fi network."} If the screen is blank, ask the owner to open the app they chose to share.</p>
            {streaming && <p>{audio ? "Only supported media can be heard. Live calls and the microphone stay private." :
              "For sound, enable Share device audio on the sharing phone before connecting."}</p>}
            <p className="live-note">The owner can end sharing at any time. No images from this view are sent to the AI.</p>
          </section>
        ) : (
          <section className="live-guide">
            <div className="live-options">
              <label htmlFor="live-language">Guidance</label>
              <select id="live-language" value={language} disabled={busy || listening}
                onChange={(event) => { stopReading(); setLanguage(event.target.value as Language); }}>
                {Object.keys(languages).map(lang => <option key={lang}>{lang}</option>)}
              </select>
            </div>
            {sharing && <div className="live-auto">
              <div>
                <label><input type="checkbox" role="switch" checked={auto} onChange={toggleAuto} disabled={!auto && busy} />Auto guide</label>
                {"speechSynthesis" in window && <label><input type="checkbox" checked={speakSteps} disabled={busy}
                  onChange={event => { stopReading(); setSpeakSteps(event.target.checked); }} />Speak steps</label>}
              </div>
              <p>{auto ?
                !context.count ? "Ask to start. Changed frames go to Groq for up to 5 minutes or 8 checks." :
                showFrame ? "Paused while you review the last frame." :
                listening || question.trim() ? "Paused while you ask a question." :
                busy ? "Checking your screen…" :
                autoStatus || `Watching for changes · ${remaining} auto checks left`
                : autoStatus || `After your first question, Auto guide sends changed frames to Groq for up to 5 minutes or ${AUTO_LIMIT} checks.`}</p>
            </div>}
            <div className="live-reply" aria-live="polite">
              {busy ? <p className="live-wait"><span className="app-mark" />Checking the frame…</p> :
                step ? <>
                  <strong>Step {context.count}</strong>
                  <p dir="auto">{step.instruction}</p>
                  {step.target && <div className="live-target"><span />{step.target.label}</div>}
                  <div className="live-step-actions">
                    {"speechSynthesis" in window && <button disabled={listening} onClick={() => readStep()}>{speaking ? "Stop reading" : "Read aloud"}</button>}
                  </div>
                </> : <p>{context.count ? "New image ready. Ask a follow-up or choose Next step." : "What would you like to do? Ask about a button, a setting or a coding error."}</p>}
              {error && <p className="live-error" role="alert">{error}</p>}
            </div>
            <form className="live-question" onSubmit={event => { event.preventDefault(); void ask(); }}>
              <textarea aria-label="Ask about the screen" value={question} onChange={event => setQuestion(event.target.value)}
                rows={2} dir="auto" maxLength={800} placeholder={listening ? "Listening…" : "What do you need help with?"}
                disabled={busy} onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches) {
                    event.preventDefault(); void ask();
                  }
                }} />
              <div>
                {dictation && <button type="button" className="live-speak" aria-pressed={listening}
                  title="Dictate a question" disabled={busy} onClick={dictate}>{listening ? "Stop mic" : "Dictate"}</button>}
                {busy ? <button type="button" className="live-secondary" onClick={() => { setAuto(false); setAutoStatus(""); pending.current?.abort(); }}>Cancel</button> :
                  context.count && !question.trim() ? <button type="button" className="live-primary" disabled={choosing || listening}
                    onClick={() => void ask(true)}>Next step →</button> :
                  <button className="live-primary" type="submit" disabled={!question.trim() || listening || choosing}>Ask →</button>}
              </div>
            </form>
            {source === "android" && <p className="live-note">Keep Chrome and the other app visible in split screen. You can also stop sharing in {screenName}.</p>}
            <p className="live-note">{sharing ? "Each check sends a fresh frame" : "Each request sends this screenshot"} and context to Groq. Hide sensitive details. Verify each step.</p>
          </section>
        )}
      </div>
    </dialog>
  );
}
