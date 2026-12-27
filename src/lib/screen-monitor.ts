// Small RGB samples stay on the device. Ignore the pointer and wait for the view to settle.
export const SAMPLE_WIDTH = 96;
export const SAMPLE_HEIGHT = 54;
export const AUTO_LIMIT = 8;
export const AUTO_DURATION = 5 * 60_000;

function changed(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 22) {
      if (++count >= a.length / 4 * 0.009) return true;
    }
  }
  return false;
}

export class ScreenMonitor {
  private baseline?: Uint8ClampedArray;
  private candidate?: Uint8ClampedArray;
  private sent: number[] = [];

  submitted(frame: Uint8ClampedArray, now: number) {
    this.baseline = frame;
    this.candidate = undefined;
    this.sent = [...this.sent.slice(-2), now];
  }

  check(frame: Uint8ClampedArray, now: number) {
    if (!this.baseline || !changed(this.baseline, frame)) {
      this.candidate = undefined;
      return "unchanged";
    }
    const stable = this.candidate && !changed(this.candidate, frame);
    this.candidate = frame;
    if (!stable) return "moving";
    // Space out automatic requests, including those following manual questions.
    if (now - this.sent.at(-1)! < 4500 || (this.sent.length === 3 && now - this.sent[0] < 62_000)) return "waiting";
    return "ready";
  }
}
