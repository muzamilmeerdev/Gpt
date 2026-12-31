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
      async seal(command: "ready" | "stop") {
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

export function connectRemote(
  pin: string, canvas: HTMLCanvasElement, match: (value: string) => void,
  onReady: () => void, onEnd: (reason: string) => void,
) {
  const topic = "realtime:zilmivo-v2-" + pin;
  const started = Date.now();
  let last = 0, ref = 0, tick = 0;
  let stopped = false, joined = false, exchanging = false;
  let socket: WebSocket | undefined;
  let link: Link | undefined;
  let timer: ReturnType<typeof setInterval>;
  let streamNumber = 0;

  function emit(event: string, payload: object) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ topic: event === "heartbeat" ? "phoenix" : topic, event, payload, ref: String(++ref) }));
  }
  function publish(event: string, payload: object) {
    emit("broadcast", { type: "broadcast", event, payload });
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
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
    if (data.byteLength < 20) {
      const command = new TextDecoder().decode(data);
      if (command === "stop") end();
      if (command === "live" && last) last = Date.now();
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
      const first = !last;
      last = Date.now();
      if (first) onReady();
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
            const packet = await link.seal("ready");
            if (stopped) return;
            publish("control", { packet });
            match(link.number);
          } finally { exchanging = false; }
        } else if (event === "screen" && link) await show(await link.open(payload.packet));
      } catch { /* Ignore unrelated, replayed or unauthenticated broadcasts. */ }
    };
    timer = setInterval(() => {
      if (stopped) return;
      if (!last && Date.now() - started > 100000) return end("Connection timed out. Check that the phone is set to Another device and start again.");
      if (last && Date.now() - last > 16000) return end("The phone disconnected.");
      if (++tick % 7 === 0) emit("heartbeat", {});
      if (link) void link.seal("ready").then(packet => { if (!stopped) publish("control", { packet }); });
      else if (joined) knock();
    }, 2000);
  }
  void connect().catch(() => end("Couldn’t open the remote connection. Try again."));
  return { stop, fresh: () => !stopped && !!last && Date.now() - last < 6000 };
}
