// Fixed loopback destination. Never accept URLs or ports from links, forms, or a paired app.
const LOOPBACK = "http://127.0.0.1:43187/";
const CONNECTION_ERROR = "Open Muzamil Mir’s Screen on this phone, choose a screen and allow Chrome’s local access when prompted.";
type Command = "pair" | "frame" | "stop";

function send(command: Command, key: string, signal: AbortSignal) {
  return fetch(LOOPBACK + command, {
    method: "POST", mode: "cors", cache: "no-store", credentials: "omit",
    redirect: "error", referrerPolicy: "no-referrer", keepalive: command === "stop",
    headers: { "X-Zilmivo-Screen": key }, signal,
  });
}

export type PhoneSession = { stop: () => void; fresh: () => boolean; preview?: import("./remote-screen").PreviewControls };

export async function enablePhoneVoice(code: string, signal: AbortSignal) {
  const request = await fetch("/api/live/link", {
    method: "POST", headers: { "X-Zilmivo-Voice-Setup": "1" }, signal, cache: "no-store",
  });
  if (!request.ok) throw Error("Sign in to enable voice.");
  const { grant } = await request.json();
  const response = await fetch(LOOPBACK + "voice", {
    method: "POST", cache: "no-store", mode: "cors", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    headers: { "X-Zilmivo-Screen": code, "X-Zilmivo-Voice": grant },
    signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  });
  if (!response.ok || await response.text() !== "OK") throw Error("Check the voice code and start again.");
}

export function connectPhone(
  code: string, canvas: HTMLCanvasElement, onReady: () => void, onEnd: (reason: string) => void
): PhoneSession {
  const controller = new AbortController();
  const { signal } = controller;
  let token = "";
  let last = 0;
  let timer: ReturnType<typeof setTimeout>;
  let waitingSince = 0;
  let failures = 0;
  const call = (cmd: Command, key: string, timeout: number) =>
    send(cmd, key, AbortSignal.any([signal, AbortSignal.timeout(timeout)]));

  function stop() {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    canvas.width = 0;
    if (token) void send("stop", token, AbortSignal.timeout(3000)).catch(() => {});
    token = "";
  }

  function end(reason: string) {
    if (signal.aborted) return;
    stop();
    onEnd(reason);
  }

  async function nextFrame() {
    if (signal.aborted) return;
    try {
      const response = await call("frame", token, 4000);
      if (!response.ok) return end("Screen sharing ended. Start a new session in Muzamil Mir’s Screen.");
      if (response.status === 204) {
        if (Date.now() - waitingSince > 18000) return end("No preview yet. Choose a visible app and try split screen.");
      } else {
        if (response.headers.get("content-type") !== "image/jpeg") throw new Error();
        const file = await response.blob();
        if (file.size > 3 * 1024 * 1024) throw new Error();
        const pixels = await createImageBitmap(file);
        try {
          if (signal.aborted) return;
          if (pixels.width > 1440 || pixels.height > 1440) throw new Error();
          if (canvas.width !== pixels.width || canvas.height !== pixels.height) {
            canvas.width = pixels.width;
            canvas.height = pixels.height;
          }
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error();
          ctx.drawImage(pixels, 0, 0);
          const first = !last;
          last = Date.now();
          if (first) onReady();
        } finally { pixels.close(); }
      }
      failures = 0;
    } catch {
      if (signal.aborted) return;
      if (++failures >= 3) return end("Lost contact with Muzamil Mir’s Screen. Check that sharing is still on and reconnect.");
    }
    if (!signal.aborted) timer = setTimeout(nextFrame, document.hidden ? 1100 : 480);
  }

  async function pair() {
    if (!/^\d{8}$/.test(code)) return end("Enter the 8 digits shown in Muzamil Mir’s Screen.");
    try {
      const response = await call("pair", code, 40000);
      if (response.status === 403) return end("That code is incorrect or already used. Check Muzamil Mir’s Screen.");
      if (!response.ok) throw new Error();
      const value = await response.text();
      if (!/^[A-Za-z0-9_-]{43}$/.test(value)) throw new Error();
      if (signal.aborted) {
        void send("stop", value, AbortSignal.timeout(3000)).catch(() => {});
        return;
      }
      token = value;
      waitingSince = Date.now();
      void nextFrame();
    } catch { end(CONNECTION_ERROR); }
  }
  void pair();
  return { stop, fresh: () => !signal.aborted && !!last && Date.now() - last < 4000 };
}
