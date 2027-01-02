export type DeviceAudio = { state: "ready" | "playing" | "retry" | "unavailable"; toggle: () => void };

// The phone advertises this channel only for an explicitly approved playback session.
// Each packet contains a little-endian sequence number and 20 ms of mono PCM16.
export function deviceAudio(channel: RTCDataChannel, listen: (on: boolean) => void,
  update: (player: DeviceAudio | null) => void) {
  let context: AudioContext | undefined;
  let nextTime = 0, last = -1;
  let closed = false;

  function status(state: DeviceAudio["state"]) {
    if (!closed) update({ state, toggle });
  }

  function mute() {
    const old = context;
    context = undefined;
    if (old) {
      listen(false);
      void old.close().catch(() => {});
    }
    nextTime = 0;
    last = -1;
  }

  async function toggle() {
    if (closed || channel.readyState !== "open") return;
    if (context) {
      mute();
      return status("ready");
    }
    try {
      const player = context = new AudioContext({ latencyHint: "interactive" });
      await player.resume();
      if (context !== player || closed) return;
      player.onstatechange = () => {
        if (context === player && player.state !== "running") {
          mute();
          status("ready");
        }
      };
      listen(true);
      status("playing");
    } catch {
      mute();
      status("retry");
    }
  }

  channel.binaryType = "arraybuffer";
  channel.onmessage = ({ data }) => {
    if (!context || context.state !== "running" || !(data instanceof ArrayBuffer) || data.byteLength !== 964) return;
    const view = new DataView(data);
    const seq = view.getUint32(0, true);
    if (seq <= last) return;
    const now = context.currentTime;
    // Leave space for lost frames, but never build up a long playback delay.
    if (last >= 0) nextTime += Math.min(3, seq - last - 1) * 0.02;
    last = seq;
    if (nextTime > now + 0.18) return;
    if (nextTime <= now) nextTime = now + 0.06;
    const buffer = context.createBuffer(1, 480, 24000);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(4 + i * 2, true) / 32768;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.start(nextTime);
    nextTime += buffer.duration;
  };
  channel.onopen = () => status("ready");
  channel.onclose = channel.onerror = () => {
    mute();
    status("unavailable");
  };
  if (channel.readyState === "open") status("ready");

  return () => {
    closed = true;
    channel.onopen = channel.onmessage = channel.onclose = channel.onerror = null;
    mute();
    update(null);
    channel.close();
  };
}
