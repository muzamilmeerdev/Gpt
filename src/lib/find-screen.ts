import type { ScreenInvite } from "./screen-devices";

type Offer = { ticket: string; fingerprint: string; expiresAt: number };
const missing = "No matching phone. Tap Connect screen in Screen 3.12 or newer, keep it open and enter the fresh digits in order. You can also scan the QR.";

async function request(digits: string, signal: AbortSignal, ticket?: string) {
  const response = await fetch("/api/live/numbers", {
    method: "POST", cache: "no-store", signal,
    headers: { "Content-Type": "application/json", "X-Screen-Numbers": "1" },
    body: JSON.stringify({ digits, ticket }),
  });
  if (response.status === 401) throw Error("Sign in again to match numbers.");
  if (response.status === 429) throw Error("Too many attempts. Try again in a minute or scan the QR.");
  if (!response.ok) throw Error(missing);
  return response.json();
}

export async function findScreen(digits: string, cancel: AbortSignal): Promise<ScreenInvite> {
  if (!/^\d{3}$/.test(digits) || new Set(digits).size !== 3) throw Error("Enter three different digits.");
  const signal = AbortSignal.any([cancel, AbortSignal.timeout(25000)]);
  const [{ channels }, config] = await Promise.all([
    request(digits, signal), fetch("/api/live/link", { cache: "no-store", signal }),
  ]);
  if (!config.ok || !Array.isArray(channels) || channels.length !== 2) throw Error(missing);
  const { url, publishableKey } = await config.json();
  const topics = channels.map(id => "realtime:zilmivo-lookup-" + id);
  const probe = crypto.randomUUID();
  const offer = await new Promise<Offer>((resolve, reject) => {
    signal.throwIfAborted();
    const socket = new WebSocket(url + "?apikey=" + encodeURIComponent(publishableKey) + "&vsn=1.0.0");
    const joined = new Set<string>();
    let ref = 0, done = false;
    let candidate: Offer | undefined;
    let retry: ReturnType<typeof setInterval>, deadline: ReturnType<typeof setTimeout>;
    function finish(error?: string) {
      if (done) return;
      done = true;
      clearInterval(retry);
      clearTimeout(deadline);
      signal.removeEventListener("abort", lost);
      socket.close();
      if (error || !candidate) reject(Error(error || missing));
      else resolve(candidate);
    }
    function lost() { finish("Phone search interrupted. Try again or scan the QR."); }
    signal.addEventListener("abort", lost, { once: true });
    function send(topic: string, event: string, payload: object) {
      if (!done && socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ topic, event, payload, ref: String(++ref) }));
    }
    function search() {
      for (const topic of topics) send(topic, "broadcast", { type: "broadcast", event: "find", payload: { probe } });
    }
    socket.onopen = () => {
      for (const topic of topics) send(topic, "phx_join", {
        config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, postgres_changes: [], private: false },
      });
    };
    socket.onerror = socket.onclose = lost;
    socket.onmessage = ({ data }) => {
      if (done || typeof data !== "string" || data.length > 1500) return;
      try {
        const msg = JSON.parse(data);
        if (!topics.includes(msg.topic)) return;
        if (msg.event === "phx_reply" && !joined.has(msg.topic)) {
          if (msg.payload.status !== "ok") return lost();
          joined.add(msg.topic);
          if (joined.size === topics.length) {
            search();
            retry = setInterval(search, 1000);
            deadline = setTimeout(() => finish(missing), 8000);
          }
          return;
        }
        if (msg.event !== "broadcast" || msg.payload.event !== "found") return;
        const item = msg.payload.payload;
        if (item.probe !== probe || !/^\d{13}\.[\w-]{22}\.[\w-]{43}$/.test(item.ticket)
            || !/^[\w-]{43}$/.test(item.fingerprint) || !Number.isSafeInteger(item.expiresAt)
            || item.expiresAt <= Date.now()) return;
        if (candidate && (candidate.ticket !== item.ticket || candidate.fingerprint !== item.fingerprint)) {
          return finish("More than one phone has these numbers. Use Share link or scan the QR.");
        }
        // Even a late first reply must leave time for a second matching phone to respond.
        if (!candidate) {
          candidate = item;
          clearTimeout(deadline);
          deadline = setTimeout(() => finish(), 2200);
        }
      } catch { /* Ignore unrelated broadcasts. */ }
    };
  });
  const { room } = await request(digits, signal, offer.ticket);
  if (!/^[\w-]{22}$/.test(room) || offer.expiresAt <= Date.now()) throw Error(missing);
  return { room, expiresAt: offer.expiresAt, fingerprint: offer.fingerprint, manual: true };
}
