"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AUTO_DURATION, AUTO_LIMIT, SAMPLE_HEIGHT, SAMPLE_WIDTH, ScreenMonitor } from "@/lib/screen-monitor";
import { languages, LIVE_FRAME_LIMIT, type Language, type LiveStep } from "@/lib/live-guide";
import { speechRecognition, type Recognition } from "./speech";

export function ScreenIcon() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2" y="3.5" width="20" height="14" rx="2.5" /><path d="M8 21h8m-4-3v3M8.5 11 12 7.5l3.5 3.5M12 8v6" />
  </svg>;
}

// Draw only pixels from the selected source. No tab names, original file metadata or audio.
function drawFrame(canvas: HTMLCanvasElement, source: HTMLVideoElement | ImageBitmap) {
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

export function LiveGuide({ onDismiss }: { onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const pending = useRef<AbortController | null>(null);
  const monitor = useRef(new ScreenMonitor());
  const autoRequest = useRef(false);
  const autoUntil = useRef(0);
  const session = useRef(0);
  const microphone = useRef<Recognition | null>(null);
  const voice = useRef<SpeechSynthesisUtterance | null>(null);
  const [source, setSource] = useState<"screen" | "image" | null>(null);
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
    pending.current?.abort();
    pending.current = null;
    monitor.current = new ScreenMonitor();
    autoRequest.current = false;
    autoUntil.current = 0;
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
  }, [release]);

  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    window.addEventListener("pagehide", reset);
    return () => {
      window.removeEventListener("pagehide", reset);
      release();
      panel.close();
    };
  }, [release, reset]);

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
      if (source === "screen") {
        const track = stream.current?.getVideoTracks()[0];
        if (!track || track.muted || track.readyState !== "live" || video.current!.readyState < 2) {
          throw new Error("Preview paused. Return to the shared window and try again.");
        }
        // Compare video with video. Resizing the encoded canvas can look like a new scene.
        baseline = sample(video.current!);
        setRatio(drawFrame(snapshot, video.current!));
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
    if (!auto || source !== "screen" || !stream.current) return;
    if (Date.now() >= autoUntil.current) {
      setAuto(false);
      setAutoStatus("Auto guide paused after 5 minutes. Turn it on again to continue.");
      return;
    }
    if (!context.count || pending.current || listening || speaking || question.trim() || showFrame) return;
    const track = stream.current.getVideoTracks()[0];
    if (!track || track.muted || track.readyState !== "live" || !video.current || video.current.readyState < 2) {
      setAutoStatus("Preview paused. Waiting for the shared screen.");
      return;
    }
    try {
      const state = monitor.current.check(sample(video.current), Date.now());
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

  return (
    <dialog ref={dialog} className={`live-dialog${enlarged ? " expanded" : ""}`} aria-labelledby="live-title"
      onCancel={(event) => { event.preventDefault(); if (enlarged) setEnlarged(false); else onDismiss(); }}>
      <header className="live-header">
        <span className="app-mark" aria-hidden="true" />
        <h2 id="live-title">Zilmivo Live</h2>
        {source && <button className="live-stop" onClick={reset}>
          {source === "screen" ? "Stop sharing" : "Clear session"}
        </button>}
        <button className="icon-button" aria-label="Close Zilmivo Live" onClick={onDismiss}>×</button>
      </header>

      <input ref={picker} type="file" hidden accept="image/png,image/jpeg,image/webp"
        onChange={(event) => { void chooseScreenshot(event.target.files?.[0]); event.target.value = ""; }} />
      <div className="live-layout">
        <div className="live-view">
          <div className="live-stage">
            {!source && <div className="live-demo" aria-hidden="true">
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
            <video ref={video} hidden={source !== "screen" || showFrame} autoPlay muted playsInline
              disablePictureInPicture disableRemotePlayback aria-label="Local screen preview" />
            <div className="live-still" hidden={!source || !showFrame} style={{ width: `min(100%, ${ratio * 100}cqh)` }}>
              <canvas ref={canvas} aria-label="Selected frame" />
              {step?.target && <span aria-hidden="true" className="live-pin"
                style={{ left: (step.target.x / 10) + "%", top: (step.target.y / 10) + "%" }} />}
            </div>
          </div>
          {source && <div className="live-toolbar">
            <span className={source === "screen" && !showFrame ? "live-badge" : ""}>{source === "image" ? "Screenshot" : showFrame ? "Last frame" : "Live preview"}</span>
            {source === "screen" && (step || showFrame) &&
              <button onClick={() => setShowFrame(!showFrame)}>{showFrame ? "Live view" : step?.target ? "Show marker" : "Last frame"}</button>}
            {source === "image" && <button disabled={busy || choosing} onClick={() => picker.current?.click()}>Replace</button>}
            <button onClick={() => setEnlarged(!enlarged)}>{enlarged ? "Back" : "Enlarge"}</button>
          </div>}
        </div>

        {!source ? (
          <section className="live-intro">
            <h3>Get help with what you see</h3>
            <p>Share a tab or window and ask how to do something. Turn on Auto guide for the next step as your screen changes.</p>
            <div className="live-choices">
              {canShare && <button className="live-primary" disabled={choosing} onClick={() => void share()}>
                <ScreenIcon />{choosing ? "Opening…" : "Share screen"}
              </button>}
              <button className={canShare ? "live-secondary" : "live-primary"} disabled={choosing}
                onClick={() => picker.current?.click()}>Choose screenshot</button>
              {!canShare && <p>This browser can’t share a live screen. Choose a screenshot and replace it after each step.</p>}
            </div>
            <p className="live-note">Preview starts on this device. Questions and Auto guide send individual images and context to Groq. Share a single tab and hide sensitive details first.</p>
            {error && <p className="live-error" role="alert">{error}</p>}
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
            {source === "screen" && <div className="live-auto">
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
            <p className="live-note">{source === "screen" ? "Each check sends a fresh frame" : "Each request sends this screenshot"} and context to Groq. Hide sensitive details. Verify each step.</p>
          </section>
        )}
      </div>
    </dialog>
  );
}
