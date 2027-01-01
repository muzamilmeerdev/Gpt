import { useEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { AppView, FocusPoint, FocusState, PreviewControls } from "@/lib/remote-screen";
import { screenVersion } from "@/lib/site";

const center: FocusPoint = { x: 0.5, y: 0.5, zoom: 1 };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const offset = (position: number, zoom: number) => Math.max(1 - zoom, Math.min(0, 0.5 - position * zoom));

type FeedProps = {
  children: ReactNode;
  active: boolean;
  mark: FocusPoint | null;
  update: (point: FocusPoint | null) => void;
  video: RefObject<HTMLVideoElement | null>;
  preview: RefObject<HTMLCanvasElement | null>;
  streaming: boolean;
};

// Use the captured image bounds, excluding the black bars around a portrait phone.
export function SharedFeed({ children, active, mark, update, video, preview, streaming }: FeedProps) {
  const [aspect, setAspect] = useState(0);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    const player = video.current!, canvas = preview.current!;
    function measure() {
      const width = streaming ? player.videoWidth : canvas.width;
      const height = streaming ? player.videoHeight : canvas.height;
      if (width && height) setAspect(width / height);
    }
    const observer = new MutationObserver(measure);
    observer.observe(canvas, { attributes: true, attributeFilter: ["width", "height"] });
    player.addEventListener("resize", measure);
    measure();
    return () => { observer.disconnect(); player.removeEventListener("resize", measure); start.current = null; };
  }, [active, streaming, video, preview]);

  const { x, y, zoom } = mark || center;
  const left = offset(x, zoom), top = offset(y, zoom);
  function finish(event: PointerEvent<HTMLDivElement>) {
    const from = start.current;
    if (!from || from.id !== event.pointerId) return;
    start.current = null;
    const box = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - from.x, dy = event.clientY - from.y;
    const drag = zoom > 1 && Math.hypot(dx, dy) > 6;
    const px = drag ? 0.5 - dx / box.width : (event.clientX - box.left) / box.width;
    const py = drag ? 0.5 - dy / box.height : (event.clientY - box.top) / box.height;
    update({ x: clamp((px - left) / zoom), y: clamp((py - top) / zoom), zoom });
  }
  const interact = active && aspect > 0;
  return <div className="shared-feed" style={interact ? {
    width: `min(100cqw, ${aspect * 100}cqh)`, height: `min(100cqh, ${100 / aspect}cqw)`,
  } : undefined}>
    <div className="shared-content" style={interact ? {
      transform: `translate(${left * 100}%,${top * 100}%) scale(${zoom})`,
    } : undefined}>{children}</div>
    {interact && <div className="shared-pointer" role="group" tabIndex={0}
      aria-label="Point on the shared preview. Use arrow keys to move the point."
      onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const step = 0.05 / zoom;
        update({ x: clamp(x + (event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0)),
          y: clamp(y + (event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0)), zoom });
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { start.current = null; }} onPointerUp={finish}>
      {mark && <span className="live-pin" style={{ left: (x * zoom + left) * 100 + "%", top: (y * zoom + top) * 100 + "%" }} />}
    </div>}
  </div>;
}

const messages: Record<FocusState, string> = {
  checking: "Checking preview controls…",
  legacy: `View only · Update Screen to ${screenVersion} on the sharing phone for preview controls.`,
  view: "View only",
  asked: "Waiting for approval. Open Screen on the sharing phone.",
  active: "Tap to point · Zoom and drag to pan",
  denied: "Request declined · View only",
  off: "Preview control ended · View only",
};

export function PreviewBar({ state, app, controls, mark, update }: {
  app: AppView;
  state: FocusState; controls?: PreviewControls; mark: FocusPoint | null; update: (point: FocusPoint | null) => void;
}) {
  const focusBusy = state === "asked" || state === "active";
  const waiting = app.state === "asked";
  const status = focusBusy ? messages[state]
    : waiting ? "Waiting for approval. Open Screen on the sharing phone."
    : app.state === "denied" ? "App control declined. Pair again to request it."
    : app.state === "off" ? "App request expired. Pair again to try."
    : app.only ? "Connected · Permission required"
    : app.state === "legacy" ? `View only · Update Screen to ${screenVersion} for app control.`
    : messages[state];
  return <div className={`preview-bar ${state}`}>
    <span role="status">{status}</span>
    {!focusBusy && app.state === "view" && <button type="button" onClick={() => controls?.requestApp()}>Request app control</button>}
    {!app.only && !waiting && state === "view" && <button type="button" onClick={() => controls?.request()}>Point &amp; zoom</button>}
    {state === "asked" && <button type="button" onClick={() => controls?.stop()}>Cancel request</button>}
    {state === "active" && <div className="preview-actions">
      {[1,2,3].map(zoom => <button key={zoom} type="button" aria-pressed={(mark?.zoom || 1) === zoom}
        onClick={() => update({ ...(mark || center), zoom })}>{zoom}×</button>)}
      <button type="button" onClick={() => update(null)}>Clear</button>
      <button className="end-control" type="button" onClick={() => controls?.stop()}>Stop control</button>
    </div>}
  </div>;
}
