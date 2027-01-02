export type ScreenDevice = { pin: string; name: string; digits?: string };
export type ScreenInvite = { room: string; expiresAt: number; fingerprint: string };

const inviteFormat = /^([A-Za-z0-9_-]{22})\.(\d{13})\.([A-Za-z0-9_-]{43})$/;

export function screenInvite(value: string): ScreenInvite | null {
  if (/^\d{8}$/.test(value)) return { room: value, expiresAt: 0, fingerprint: "" };
  const parts = inviteFormat.exec(value);
  if (!parts || !Number(parts[2])) return null;
  return { room: parts[1], expiresAt: Number(parts[2]), fingerprint: parts[3] };
}

// Only accept the Android companion's remote pairing format. Never open scanned links.
export function parseScreenQr(text: string): string | null {
  const prefix = "ZILMIVO:SCREEN:2:";
  if (text.startsWith(prefix)) {
    const value = text.slice(prefix.length);
    return screenInvite(value)?.fingerprint ? value : null;
  }
  return /^ZILMIVO:SCREEN:1:([0-9]{8})$/.exec(text)?.[1] ?? null;
}

function deviceName(name: string) {
  return name.replace(/[^\p{L}\p{N} ._()+-]/gu, "").trim().slice(0, 48) || "Android phone";
}

export function parseDeviceLink(hash: string): ScreenDevice | null {
  const current = /^#screen-device-([^/]{80})\/(\d{3})\/([^/]{1,512})$/.exec(hash);
  if (current) {
    try { return readDevice(current[1], decodeURIComponent(current[3]), current[2]); }
    catch { return null; }
  }
  const match = /^#screen-device-(\d{8})\/(.{1,512})$/.exec(hash);
  if (!match) return null;
  try { return { pin: match[1], name: deviceName(decodeURIComponent(match[2])) }; }
  catch { return null; }
}

// A number is a confirmation choice, never a room identifier. Keep the invitation in the fragment.
function readDevice(pin: string, name: string, digits: unknown): ScreenDevice | null {
  const invite = screenInvite(pin);
  if (!invite) return null;
  if (!invite.fingerprint) return digits === undefined ? { pin, name: deviceName(name) } : null;
  if (typeof digits !== "string" || !/^\d{3}$/.test(digits) || new Set(digits).size !== 3) return null;
  return { pin, name: deviceName(name), digits };
}

export function parseViewerLink(hash: string): ScreenDevice | null {
  const match = /^#screen-join-([^/]{80})\/(\d{3})$/.exec(hash);
  return match ? readDevice(match[1], "Android phone", match[2]) : null;
}

const bytes = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const encode = (data: Uint8Array) => btoa(String.fromCharCode(...data));

// Both clients must be signed into the same account. Advertising never authorizes viewing.
export function discoverPhones(
  phone: ScreenDevice | null, update: (list: ScreenDevice[]) => void,
  status: (state: "online" | "expired" | "unavailable") => void,
) {
  const controller = new AbortController();
  const found = new Map<string, ScreenDevice & { seen: number }>();
  let socket: WebSocket | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const expires = phone && screenInvite(phone.pin)?.expiresAt;
  const lifetime = expires ? Math.min(120000, expires - Date.now()) : 120000;
  const deadline = setTimeout(() => finish("expired"), Math.max(0, lifetime));
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    controller.abort();
    clearInterval(timer);
    clearTimeout(deadline);
    socket?.close();
    found.clear();
  }
  function finish(state: "expired" | "unavailable") {
    if (stopped) return;
    stop();
    update([]);
    status(state);
  }
  async function start() {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
    const [account, config] = await Promise.all([
      fetch("/api/live/devices", { method: "POST", headers: { "X-Zilmivo-Devices": "1" }, cache: "no-store", signal }),
      fetch("/api/live/link", { cache: "no-store", signal }),
    ]);
    if (!account.ok || !config.ok) throw Error();
    const { url, publishableKey } = await config.json();
    const { topic: id, keys, now } = await account.json();
    const startTime = performance.now();
    const time = () => now + Math.floor(performance.now() - startTime);
    const topic = "realtime:zilmivo-find-" + id;
    const cipherKeys = await Promise.all((keys as string[]).map(k =>
      crypto.subtle.importKey("raw", bytes(k), "AES-GCM", false, ["encrypt", "decrypt"])));
    if (stopped) return;
    const ws = socket = new WebSocket(url + "?apikey=" + encodeURIComponent(publishableKey) + "&vsn=1.0.0");
    let ref = 0, tick = 0;
    function emit(event: string, payload: object) {
      if (!stopped && ws.readyState === WebSocket.OPEN)
        ws.send(JSON.stringify({ topic: event === "heartbeat" ? "phoenix" : topic, ref: String(++ref), event, payload }));
    }
    async function announce() {
      if (!phone || stopped) return;
      if (expires && expires <= time()) return finish("expired");
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new TextEncoder().encode(JSON.stringify({ ...phone, sent: time() }));
      const body = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cipherKeys[0], data);
      emit("broadcast", { type: "broadcast", event: "phone", payload: { box: encode(iv) + encode(new Uint8Array(body)) } });
    }
    ws.onopen = () => emit("phx_join", { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, postgres_changes: [], private: false } });
    ws.onclose = ws.onerror = () => finish("unavailable");
    ws.onmessage = async ({ data }) => {
      if (stopped || typeof data !== "string" || data.length > 2000) return;
      try {
        const msg = JSON.parse(data);
        if (msg.topic !== topic) return;
        if (msg.event === "phx_reply" && !timer) {
          if (msg.payload.status !== "ok") return finish("unavailable");
          status("online");
          timer = setInterval(() => {
            if (++tick % 5 === 0) emit("heartbeat", {});
            if (phone) void announce().catch(() => finish("unavailable"));
            else {
              for (const [key, item] of found) {
                const until = screenInvite(key)?.expiresAt;
                if (time() - item.seen > 9000 || (until && until <= time())) found.delete(key);
              }
              update([...found.values()]);
            }
          }, 2500);
          return await announce();
        }
        if (phone || msg.event !== "broadcast" || msg.payload.event !== "phone") return;
        const box = bytes(msg.payload.payload.box);
        for (const key of cipherKeys) {
          try {
            const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.slice(0,12) }, key, box.slice(12));
            const device = JSON.parse(new TextDecoder().decode(data));
            if (stopped || typeof device.name !== "string" || typeof device.pin !== "string" ||
                !Number.isSafeInteger(device.sent) || Math.abs(time() - device.sent) > 9000) return;
            const trusted = readDevice(device.pin, device.name, device.digits);
            const until = trusted && screenInvite(trusted.pin)?.expiresAt;
            if (!trusted || (until && until <= time())) return;
            found.set(trusted.pin, { ...trusted, seen: device.sent });
            update([...found.values()]);
            return;
          } catch { /* A neighbouring time window may match. */ }
        }
      } catch { /* Ignore unrelated packets. */ }
    };
  }
  void start().catch(() => finish("unavailable"));
  return stop;
}
