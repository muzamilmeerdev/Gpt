import { useEffect, useRef, useState } from "react";
import type { PanelState, PreviewControls } from "@/lib/remote-screen";

const guide = [
  ["Who is connected?", "Only the viewer whose digits the phone owner confirmed. End the session if either person is unsure."],
  ["What can I control?", "Open tabs, change the shared text size, scroll and check off steps in Screen. Video is off. You cannot open other apps or change account settings."],
  ["How do we use steps?", "Add up to eight short instructions. Both people see the same list and can mark any step complete or undo it."],
  ["What should I keep private?", "Never ask for passwords, payment details or verification codes. Keep personal details out of the list."],
  ["How do I scroll?", "Use Up and Down to scroll both panels together. Swipe or use the mouse wheel to read on your device."],
  ["How do we stop?", "Either person can stop. Leaving Screen on the sharing phone also disconnects. Steps disappear and a new connection requires a fresh code and approval."],
];

export function SessionPanel({ panel, action }: { panel: PanelState; action: PreviewControls["action"] }) {
  const { tab, large, done, steps, position } = panel;
  const [draft, setDraft] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const count = steps.filter((_, i) => done & (1 << i)).length;
  useEffect(() => {
    const view = body.current!;
    view.scrollTop = (view.scrollHeight - view.clientHeight) * position / 100;
  }, [tab, position, large, steps.length, panel.revision]);

  return <section className="session-panel" aria-label="Shared Screen panel">
    <div className="session-status"><span className="live-badge">App control on</span>Video off</div>
    <div className="session-tabs">
      {(["session", "steps", "help"] as const).map(name => <button type="button" key={name}
        aria-pressed={tab === name} onClick={() => action(name)}>
        {name[0].toUpperCase() + name.slice(1)}
      </button>)}
    </div>
    <div className={"session-body" + (large ? " large" : "")} ref={body} tabIndex={0}>
      {tab === "session" ? <>
        <h3>Working together</h3>
        <p>Your actions appear on the phone’s Screen panel. Only this panel is shared.</p>
        <button type="button" aria-pressed={large} onClick={() => action("size")}>
          {large ? "Use standard text" : "Use large text"}
        </button>
        <h3>Shared steps</h3>
        <p>{count} of {steps.length} complete</p>
        <button type="button" onClick={() => action("steps")}>Open steps</button>
      </> : tab === "steps" ? <>
        <h3>Shared steps</h3>
        <p>Both of you can check off steps. Never include passwords or codes.</p>
        {steps.map((step, i) => <button type="button" className="session-step" key={i}
          aria-pressed={!!(done & (1 << i))} onClick={() => action(`check:${i}`)}>
          <span aria-hidden="true">{done & (1 << i) ? "✓" : "○"}</span><bdi>{step}</bdi>
        </button>)}
        <p role="status">{count} of {steps.length} complete · Cleared at disconnect</p>
      </> : guide.map(([title, body]) => <div key={title}><h3>{title}</h3><p>{body}</p></div>)}
    </div>
    {tab === "steps" && steps.length < 8 && <form onSubmit={event => {
      event.preventDefault();
      if (draft.trim()) { action(`add:${draft.trim()}`); setDraft(""); }
    }}>
      <input type="text" maxLength={120} value={draft} placeholder="Add a step" aria-label="Add a step"
        autoComplete="off" onChange={event => setDraft(event.target.value)} />
      <button type="submit" disabled={!draft.trim()}>Add</button>
    </form>}
    <div className="session-scroll">
      <button type="button" disabled={!position} onClick={() => action("up")}>↑ Up</button>
      <span>Both screens</span>
      <button type="button" disabled={position === 100} onClick={() => action("down")}>↓ Down</button>
    </div>
  </section>;
}
