// Only public keys and authenticated ciphertext cross the Realtime channel.
// Each attempt generates a fresh P-256 key pair. Each direction has its own key.
const encode = (value: string) => new TextEncoder().encode(value);
const decode = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const base64 = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)));

export async function createViewer(topic: string) {
  const subtle = crypto.subtle;
  const pair = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const publicKey = base64(await subtle.exportKey("spki", pair.publicKey));
  let received = 0;
  let sent = 0;
  async function exchange(remote: string) {
    const peer = await subtle.importKey("spki", decode(remote), { name: "ECDH", namedCurve: "P-256" }, false, []);
    const shared = await subtle.deriveBits({ name: "ECDH", public: peer }, pair.privateKey, 256);
    const root = await subtle.importKey("raw", shared, "HKDF", false, ["deriveBits"]);
    const derive = (info: string) => subtle.deriveBits({ name: "HKDF", salt: encode(topic), info: encode(info), hash: "SHA-256" }, root, 256);
    const screen = await subtle.importKey("raw", await derive("screen"), "AES-GCM", false, ["decrypt"]);
    const control = await subtle.importKey("raw", await derive("control"), "AES-GCM", false, ["encrypt"]);
    const digits = new DataView(await derive("compare")).getUint32(0) & 0x7fffffff;
    return {
      number: String(digits % 1000000).padStart(6, "0"),
      async seal(command: string) {
        const iv = new Uint8Array(12);
        new DataView(iv.buffer).setUint32(8, ++sent);
        const body = await subtle.encrypt({ name: "AES-GCM", iv }, control, encode(command));
        return base64(iv.buffer) + base64(body);
      },
      async open(message: string) {
        if (message.length > 242000) throw Error("Oversized frame");
        const bytes = decode(message);
        const view = new DataView(bytes.buffer);
        const seq = view.getUint32(8);
        if (view.getUint32(0) || view.getUint32(4) || seq <= received) throw Error("Old packet");
        const result = await subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) }, screen, bytes.subarray(12));
        if (seq <= received) throw Error("Out of order");
        received = seq;
        return new Uint8Array(result);
      },
    };
  }
  return { publicKey, exchange };
}

type Link = Awaited<ReturnType<Awaited<ReturnType<typeof createViewer>>["exchange"]>>;

export type FocusState = "checking" | "legacy" | "view" | "asked" | "active" | "denied" | "off";
export type FocusPoint = { x: number; y: number; zoom: number };
export type PanelState = {
  tab: "session" | "steps" | "help";
  large: boolean;
  steps: string[];
  done: number;
  position: number;
  revision: number;
};
export type AppView = { state: FocusState; only: boolean; panel?: PanelState };
export type PanelAction = PanelState["tab"] | "size" | "up" | "down" | `check:${number}` | `add:${string}`;

function readPanel(json: string): PanelState | undefined {
  const data = JSON.parse(json);
  if (data && ["session", "steps", "help"].includes(data.tab) && typeof data.large === "boolean" &&
      Array.isArray(data.steps) && data.steps.length <= 8 &&
      data.steps.every((text: unknown) => typeof text === "string" && text.length <= 120) &&
      Number.isInteger(data.done) && data.done >= 0 && data.done <= 255 &&
      Number.isInteger(data.position) && data.position >= 0 && data.position <= 100 &&
      Number.isSafeInteger(data.revision) && data.revision >= 0) return data;
}

export type PreviewControls = {
  requestApp: () => void;
  action: (action: PanelAction) => void;
  request: () => void;
  stop: () => void;
  point: (point: FocusPoint | null) => void;
};

export function connectRemote(
  pin: string, canvas: HTMLCanvasElement, match: (value: string) => void,
  onReady: () => void, onEnd: (reason: string) => void,
  video?: HTMLVideoElement, onVideo?: (streaming: boolean) => void,
  onFocus?: (state: FocusState) => void,
  onApp?: (view: AppView) => void,
) {
  const topic = "realtime:zilmivo-v2-" + pin;
  const started = Date.now();
  let last = 0, ref = 0, tick = 0;
  let stopped = false, joined = false, exchanging = false;
  let socket: WebSocket | undefined;
  let link: Link | undefined;
  let timer: ReturnType<typeof setInterval>;
  let streamNumber = 0;
  let direct: RTCPeerConnection | undefined;
  let canStream = !!video && typeof RTCPeerConnection !== "undefined";
  let streaming = false;
  const candidates: RTCIceCandidateInit[] = [];
  let sending = Promise.resolve(), receiving = Promise.resolve();
  let focus: FocusState = "checking", checks = 0;
  let app: AppView = { state: "checking", only: false };
  let appChecks = 0, askedAt = 0;
  const busy = (s: FocusState) => s === "asked" || s === "active";
  function appStatus(state: FocusState, panel?: PanelState) {
    if (stopped || (app.state === state && app.panel?.revision === panel?.revision)) return;
    app = { state, only: app.only, panel };
    onApp?.(app);
  }
  function status(next: FocusState) {
    if (focus === next || stopped) return;
    focus = next;
    onFocus?.(next);
  }
  const preview: PreviewControls = {
    requestApp() {
      if (stopped || !last || Date.now() - last > 6000 || app.state !== "view" || busy(focus)) return;
      askedAt = Date.now();
      appStatus("asked");
      void control("app:request");
    },
    action(action) {
      if (stopped || app.state !== "active" || Date.now() - last > 6000) return;
      void control("app:" + action);
    },
    request() {
      if (!stopped && last && !app.only && !busy(app.state) && focus === "view") {
        status("asked");
        void control("focus:request");
      }
    },
    stop() {
      if (!stopped && (focus === "asked" || focus === "active")) {
        status("off");
        void control("focus:stop");
      }
    },
    point(mark) {
      if (stopped || focus !== "active" || Date.now() - last > 6000) return;
      if (!mark) { void control("focus:clear"); return; }
      const { x, y, zoom } = mark;
      if (![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1) || ![1,2,3].includes(zoom)) return;
      void control(`focus:mark:${Math.round(x*1000)}:${Math.round(y*1000)}:${zoom}`);
    },
  };

  function emit(event: string, payload: object) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ topic: event === "heartbeat" ? "phoenix" : topic, event, payload, ref: String(++ref) }));
  }
  function publish(event: string, payload: object) {
    emit("broadcast", { type: "broadcast", event, payload });
  }
  // Keep ICE, descriptions and heartbeats in order even if WebCrypto completes out of order.
  function control(data: string) {
    sending = sending.then(async () => {
      if (!link || stopped) return;
      const packet = await link.seal(data);
      if (!stopped) publish("control", { packet });
    }).catch(() => end("The connection was interrupted."));
    return sending;
  }
  function closeVideo() {
    canStream = false;
    const old = direct;
    direct = undefined;
    old?.close();
    if (video) {
      video.onplaying = null;
      video.srcObject = null;
    }
    if (!stopped && streaming) onVideo?.(false);
    streaming = false;
  }
  function fallback() {
    if (!canStream || stopped) return;
    closeVideo();
    void control("fallback");
  }
  function firstFrame() {
    const first = !last;
    last = Date.now();
    if (first) {
      onReady();
      if (onFocus && !app.only) void control("focus:hello");
      if (onApp) void control("app:hello");
    }
  }
  async function signal(data: Uint8Array) {
    if (!video || !canStream || stopped) return;
    try {
      const msg = JSON.parse(new TextDecoder().decode(data));
      if (typeof msg.ice === "string") {
        const ice = { candidate: msg.ice, sdpMid: msg.mid, sdpMLineIndex: msg.line };
        if (direct?.remoteDescription) await direct.addIceCandidate(ice).catch(() => {});
        else if (candidates.length < 64) candidates.push(ice);
        return;
      }
      if (direct || typeof msg.offer !== "string" || msg.offer.length > 32000) return;
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      direct = pc;
      pc.onconnectionstatechange = () => {
        if (pc === direct && ["failed", "disconnected", "closed"].includes(pc.connectionState)) fallback();
      };
      pc.onicecandidate = ({ candidate }) => {
        if (pc === direct && candidate) void control(JSON.stringify({
          ice: candidate.candidate, mid: candidate.sdpMid ?? "0", line: candidate.sdpMLineIndex ?? 0,
        }));
      };
      pc.ontrack = ({ track }) => {
        if (pc !== direct || track.kind !== "video") return;
        video.muted = true;
        video.onplaying = () => {
          if (pc !== direct || stopped || streaming) return;
          streaming = true;
          onVideo?.(true);
          firstFrame();
          void control("playing");
        };
        track.onended = () => { if (pc === direct) fallback(); };
        video.srcObject = new MediaStream([track]);
        void video.play().catch(() => { if (pc === direct) fallback(); });
      };
      await pc.setRemoteDescription({ type: "offer", sdp: msg.offer });
      for (const ice of candidates.splice(0)) await pc.addIceCandidate(ice).catch(() => {});
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc === direct) await control(JSON.stringify({ answer: answer.sdp }));
    } catch { fallback(); }
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    closeVideo();
    canvas.width = 0;
    if (link && socket?.readyState === WebSocket.OPEN) {
      void link.seal("stop").then(packet => publish("control", { packet })).catch(() => {}).finally(() => socket?.close());
    } else socket?.close();
  }
  function end(reason = "Sharing ended. Reconnect using a new code.") {
    if (stopped) return;
    stop();
    onEnd(reason);
  }
  async function show(data: Uint8Array<ArrayBuffer>) {
    if (stopped) return;
    if (data[0] === 112 && data.byteLength <= 8192 && busy(app.state)) {
      const message = new TextDecoder().decode(data);
      if (!message.startsWith("panel:")) return;
      const panel = readPanel(message.slice(6));
      if (!panel || (app.panel && panel.revision < app.panel.revision)) return;
      if (!app.panel) {
        closeVideo();
        canvas.width = 0;
      }
      last = Date.now();
      appStatus("active", panel);
      return;
    }
    if (data[0] === 123) return signal(data);
    if (data.byteLength < 20) {
      const command = new TextDecoder().decode(data);
      if (onApp && command === "app:paired" && (!last || app.only)) {
        if (!last) {
          closeVideo();
          app = { state: "view", only: true };
          onApp(app);
        }
        firstFrame();
        return;
      }
      if (onApp && last) {
        if (command === "app:view" && (app.state === "checking" || app.state === "legacy")) appStatus("view");
        if (command === "app:denied" && app.state === "asked") appStatus("denied");
        if (command === "app:off" && busy(app.state)) {
          if (app.state === "active") return end();
          appStatus("off");
        }
      }
      if (onFocus && last && focus !== "off" && focus !== "denied") {
        if (command === "focus:view" && (focus === "checking" || focus === "legacy")) status("view");
        if (command === "focus:active" && focus === "asked") status("active");
        if (command === "focus:denied") status("denied");
        if (command === "focus:off") status("off");
      }
      if (command === "stop") end();
      if (command === "fallback") closeVideo();
      if (command === "live" && last) last = Date.now();
      return;
    }
    if (app.only || app.panel || data[0] !== 255 || data[1] !== 216) return;
    const seq = ++streamNumber;
    const image = await createImageBitmap(new Blob([data], { type: "image/jpeg" }));
    try {
      if (stopped || seq !== streamNumber || image.width > 1440 || image.height > 1440) return;
      if (canvas.width !== image.width || canvas.height !== image.height) {
        canvas.width = image.width;
        canvas.height = image.height;
      }
      canvas.getContext("2d")!.drawImage(image, 0, 0);
      firstFrame();
    } finally { image.close(); }
  }
  async function connect() {
    const config = await fetch("/api/live/link", { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!config.ok || !/^\d{8}$/.test(pin)) throw Error();
    const { url, publishableKey } = await config.json();
    const viewer = await createViewer(topic);
    if (stopped) return;
    socket = new WebSocket(url + "?apikey=" + encodeURIComponent(publishableKey) + "&vsn=1.0.0");
    socket.onopen = () => emit("phx_join", { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, postgres_changes: [], private: false } });
    socket.onclose = () => end();
    socket.onerror = () => end("Could not connect to the sharing service.");
    const knock = () => publish("knock", { key: viewer.publicKey });
    socket.onmessage = async ({ data }) => {
      if (stopped || typeof data !== "string" || data.length > 265000) return;
      try {
        const msg = JSON.parse(data);
        if (msg.topic !== topic) return;
        if (msg.event === "phx_reply" && !joined) {
          if (msg.payload.status !== "ok") return end("The sharing service is unavailable.");
          joined = true;
          knock();
          return;
        }
        if (msg.event !== "broadcast") return;
        const { event, payload } = msg.payload;
        if (event === "hello" && payload.to === viewer.publicKey && !link && !exchanging) {
          exchanging = true;
          try {
            link = await viewer.exchange(payload.key);
            if (canStream) await control("video");
            await control("ready");
            if (stopped) return;
            match(link.number);
          } finally { exchanging = false; }
        } else if (event === "screen" && link) {
          const active = link;
          receiving = receiving.then(async () => {
            if (!stopped) await show(await active.open(payload.packet));
          }).catch(() => {});
        }
      } catch { /* Ignore unrelated, replayed or unauthenticated broadcasts. */ }
    };
    timer = setInterval(() => {
      if (stopped) return;
      if (!last && Date.now() - started > 100000) return end("Connection timed out. Check that the phone is set to Another device and start again.");
      if (last && Date.now() - last > 16000) return end("The phone disconnected.");
      if (last && onApp) {
        if (busy(app.state) && Date.now() - last > 8000) return end("Phone disconnected. App control ended.");
        if (app.state === "asked" && Date.now() - askedAt > 48000) return end("App request timed out. Pair again.");
        if (app.state === "checking" && ++appChecks > 3) appStatus("legacy");
        if (app.state === "checking" || (tick % 2 === 0 && busy(app.state))) void control("app:hello");
      }
      if (last && onFocus && !app.only && !busy(app.state)) {
        if (Date.now() - last > 8000) preview.stop();
        if (focus === "checking" && ++checks > 3) status("legacy");
        if (focus === "checking" || (tick % 2 === 0 && (focus === "active" || focus === "asked")))
          void control("focus:hello");
      }
      if (++tick % 7 === 0) emit("heartbeat", {});
      if (link) void control("ready");
      else if (joined) knock();
    }, 2000);
  }
  void connect().catch(() => end("Couldn’t open the remote connection. Try again."));
  return { stop, preview, fresh: () => !stopped && !!last && Date.now() - last < 6000 };
}
