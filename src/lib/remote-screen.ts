import type { ScreenInvite } from "./screen-devices";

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
  async function exchange(remote: string, fingerprint = "") {
    const encoded = decode(remote);
    if (fingerprint) {
      const digest = base64(await subtle.digest("SHA-256", encoded)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      if (digest !== fingerprint) throw Error("The phone does not match this QR.");
    }
    const peer = await subtle.importKey("spki", encoded, { name: "ECDH", namedCurve: "P-256" }, false, []);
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

export type ViewerCheck = {
  number: string;
  words?: string;
  digits: string;
  selected: string;
  confirmed: boolean;
  pick: (digit: string) => void;
};

function checkWords(number: string) {
  const colors = "Amber Aqua Blue Coral Gold Green Indigo Ivory Jade Lime Mint Navy Olive Pink Plum Red Rose Ruby Sand Silver Sky Snow Teal Violet".split(" ");
  const symbols = "Bear Bird Boat Cat Cloud Deer Dove Eagle Fish Fox Hill Horse Kite Lake Leaf Lion Moon Oak Owl Panda Pine Star Sun Tiger".split(" ");
  const n = Number(number);
  return colors[Math.floor(n / symbols.length) % colors.length] + " " + symbols[n % symbols.length];
}

export function connectRemote(
  invite: ScreenInvite, canvas: HTMLCanvasElement, match: (value: ViewerCheck) => void,
  onReady: () => void, onEnd: (reason: string) => void,
  video?: HTMLVideoElement, onVideo?: (streaming: boolean) => void,
  onWaitingForScreen?: () => void,
  initialPick?: { digits: string; digit: string },
  onAudio?: (channel: RTCDataChannel, listen: (enabled: boolean) => void) => () => void,
) {
  const topic = "realtime:zilmivo-v2-" + invite.room;
  const started = Date.now();
  let last = 0, ref = 0, tick = 0;
  let stopped = false, joined = false, exchanging = false;
  let socket: WebSocket | undefined;
  let link: Link | undefined;
  let timer: ReturnType<typeof setInterval>;
  let streamNumber = 0;
  let direct: RTCPeerConnection | undefined;
  let closeAudio: (() => void) | undefined;
  let canStream = !!video && typeof RTCPeerConnection !== "undefined";
  let streaming = false, approved = false;
  let digits = "", selected = "", confirmed = false;
  let interrupted: ReturnType<typeof setTimeout> | undefined;
  const candidates: RTCIceCandidateInit[] = [];
  let sending = Promise.resolve(), receiving = Promise.resolve();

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
  function showCheck() {
    if (link && !stopped && !approved && !last) match({ number: invite.fingerprint ? "" : link.number,
      words: invite.manual ? checkWords(link.number) : undefined, digits, selected, confirmed, pick });
  }
  function pick(digit: string) {
    if (stopped || approved || last || selected || digit.length !== 1 || !digits.includes(digit)) return;
    selected = digit;
    showCheck();
    void control("pick:" + digit);
  }
  function closeVideo() {
    canStream = false;
    clearTimeout(interrupted);
    const old = direct;
    direct = undefined;
    closeAudio?.();
    closeAudio = undefined;
    old?.close();
    if (video) {
      video.onplaying = null;
      video.onwaiting = null;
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
  // Give a brief network handoff time to recover. A stalled track can otherwise
  // look live indefinitely while the separate pairing connection keeps working.
  function checkPlayback() {
    if (interrupted || !streaming || stopped) return;
    interrupted = setTimeout(fallback, 4000);
  }
  function recovered() {
    clearTimeout(interrupted);
    interrupted = undefined;
  }
  function firstFrame() {
    const first = !last;
    last = Date.now();
    if (first) onReady();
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
      pc.ondatachannel = ({ channel }) => {
        if (pc !== direct || stopped || closeAudio || !onAudio || channel.label !== "device-audio-v1") {
          channel.close();
          return;
        }
        closeAudio = onAudio(channel, listen => {
          if (pc === direct && streaming && !stopped) void control(JSON.stringify({ listen }));
        });
      };
      pc.onconnectionstatechange = () => {
        if (pc !== direct) return;
        if (pc.connectionState === "disconnected") checkPlayback();
        if (pc.connectionState === "connected" && video.readyState >= 3) recovered();
        if (pc.connectionState === "failed" || pc.connectionState === "closed") fallback();
      };
      pc.onicecandidate = ({ candidate }) => {
        if (pc === direct && candidate) void control(JSON.stringify({
          ice: candidate.candidate, mid: candidate.sdpMid ?? "0", line: candidate.sdpMLineIndex ?? 0,
        }));
      };
      pc.ontrack = ({ track }) => {
        if (pc !== direct || track.kind !== "video") return;
        video.muted = true;
        video.onwaiting = checkPlayback;
        video.onplaying = () => {
          if (pc !== direct || stopped) return;
          recovered();
          if (streaming) return;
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
  function end(reason = "Sharing ended. Ask the phone owner to start a new session.") {
    if (stopped) return;
    stop();
    onEnd(reason);
  }
  async function show(data: Uint8Array<ArrayBuffer>) {
    if (stopped) return;
    if (data[0] === 123) return signal(data);
    if (data.byteLength < 20) {
      const command = new TextDecoder().decode(data);
      if (command === "mismatch") return end("The numbers didn’t match. Nothing was shared. Start a new session.");
      if (!digits && /^choices:[0-9]{3}$/.test(command)) {
        const choices = command.slice(8);
        if (new Set(choices).size !== 3 || (initialPick && (initialPick.digits !== choices ||
            (initialPick.digit && (initialPick.digit.length !== 1 || !choices.includes(initialPick.digit)))))) {
          return end("These numbers do not match the phone. Ask for a new invitation.");
        }
        digits = choices;
        if (initialPick?.digit) pick(initialPick.digit);
        else showCheck();
      } else if (selected && command === "picked:" + selected) {
        confirmed = true;
        showCheck();
      }
      // A legacy 3.5 app-only connection never produces screen frames.
      if (command === "app:paired" && !last) return end("Update Screen on the sharing phone, tap Connect screen and pair with the new QR.");
      if (command === "stop") end();
      if (command === "fallback") closeVideo();
      if (command === "live") {
        if (last) last = Date.now();
        else if (!approved) { approved = true; onWaitingForScreen?.(); }
      }
      return;
    }
    if (data[0] !== 255 || data[1] !== 216) return;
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
    if (!config.ok) throw Error();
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
            link = await viewer.exchange(payload.key, invite.fingerprint);
            if (stopped) return;
            if (!invite.fingerprint && payload.numberMatch !== true) {
              return end("This older phone needs an update. Install the latest Screen app and share a new QR.");
            }
            if (canStream) await control("video");
            await control("ready");
          } catch {
            end("Couldn’t verify the phone. Ask for a new invitation.");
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
      if (!digits && !approved && !last && Date.now() - started > 20000)
        return end("The phone didn’t respond. Keep Screen open, start a fresh connection and try again.");
      if (!last && !approved && invite.expiresAt && Date.now() >= invite.expiresAt) {
        return end("This invitation expired. Ask the phone owner to tap Connect screen again.");
      }
      if (!last && Date.now() - started > 120000) return end(approved
        ? "No screen appeared. Choose the app you want to share, then switch to it after approval."
        : "Connection timed out. Tap Connect screen on the phone and try again.");
      if (last && Date.now() - last > 16000) return end("The phone disconnected.");
      if (++tick % 7 === 0) emit("heartbeat", {});
      if (link) void control("ready");
      else if (joined) knock();
    }, 2000);
  }
  void connect().catch(() => end("Couldn’t open the remote connection. Try again."));
  return { stop, fresh: () => !stopped && !!last && Date.now() - last < 6000 };
}
