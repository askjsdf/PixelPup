import {
  memo, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent,
} from "react";
import { ArrowUp, MousePointer2, RotateCcw, Undo2, X } from "lucide-react";
import { drag, framePercent, hint, position, same, type Point } from "@/lib/lab/composition";
import { bandanaSVG, blank, centered, clampPlacement, frame, type Placement, type Project } from "@/lib/lab/project";
import s from "./Lab.module.css";

export function useCanvas(value: Placement, save: (placement: Placement) => void, disabled: boolean) {
  const [history, setHistory] = useState<Placement[]>([]);
  const [draft, setDraft] = useState<Placement | null>(null);
  const [selected, select] = useState(false);
  const [enabled, enable] = useState(true);
  function apply(next: Placement) {
    setDraft(null);
    if (disabled || same(value, next)) return;
    setHistory(h => [...h.slice(-29), value]);
    save(next);
  }
  function undo() {
    if (disabled || !history.length) return;
    setDraft(null);
    save(history[history.length - 1]);
    setHistory(h => h.slice(0, -1));
  }
  function resetTools() {
    setDraft(null);
    setHistory([]);
    select(false);
  }
  function keyboard(e: KeyboardEvent) {
    if (disabled) return;
    const { x, y, scale } = value;
    const step = e.shiftKey ? 6 : 1;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") undo();
    else if (e.key === "Home") apply(centered);
    else if (e.key === "Escape") select(false);
    else if (e.key === "ArrowLeft") apply(clampPlacement({ ...value, x: x - step }));
    else if (e.key === "ArrowRight") apply(clampPlacement({ ...value, x: x + step }));
    else if (e.key === "ArrowUp") apply(clampPlacement({ ...value, y: y - step }));
    else if (e.key === "ArrowDown") apply(clampPlacement({ ...value, y: y + step }));
    else if (e.key === "+" || e.key === "=") apply(clampPlacement({ ...value, scale: scale + 10 }));
    else if (e.key === "-") apply(clampPlacement({ ...value, scale: scale - 10 }));
    else return;
    e.preventDefault();
  }
  return { apply, undo, canUndo: !!history.length, resetTools, selected, select, enabled, enable, keyboard,
    disabled, live: draft || value, setDraft };
}
type Tools = ReturnType<typeof useCanvas>;

// Keep the full-size local raster decoded across drag frames. Only the coordinates of the
// existing commerce SVG change. With the overlay off the renderer receives the saved design.
const Proof = memo(function Proof({ source, local, placement }: Pick<Project, "source" | "local" | "placement">) {
  const svg = bandanaSVG({ ...blank, target: "bandana", source, local, placement });
  return <div className={s.triangle} role="img" aria-label="Bandana front preview"
    dangerouslySetInnerHTML={{ __html: svg }} />;
});

export function Canvas({ project, tools }: { project: Project; tools: Tools }) {
  const surface = useRef<HTMLDivElement>(null);
  const contacts = useRef(new Map<number, Point>());
  const gesture = useRef({ initial: tools.live, current: tools.live, start: [] as Point[], width: 0 });
  const interactive = tools.enabled && !!project.source;
  const { left, top } = position(tools.live);
  const description = useId();

  useLayoutEffect(() => {
    if (!interactive) return;
    const svg = surface.current?.querySelector("svg");
    const image = svg?.querySelector("image");
    if (!image || !svg) return;
    const { x, y, size } = position(tools.live);
    for (const rect of svg.querySelectorAll("rect[rx]")) {
      rect.setAttribute("x", String(x - frame.size / 2));
      rect.setAttribute("y", String(y - frame.size / 2));
    }
    image.setAttribute("width", String(size));
    image.setAttribute("height", String(size));
    image.setAttribute("x", String(x - size / 2));
    image.setAttribute("y", String(y - size / 2));
  }, [tools.live, interactive, project.source, project.local]);

  function begin(e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || contacts.current.size >= 2 || !surface.current) return;
    const initial = contacts.current.size ? gesture.current.current : tools.live;
    e.currentTarget.setPointerCapture(e.pointerId);
    contacts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = {
      initial, current: initial, start: [...contacts.current.values()], width: surface.current.getBoundingClientRect().width,
    };
    tools.select(true);
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (!contacts.current.has(e.pointerId)) return;
    contacts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const value = drag(g.initial, g.width, g.start, [...contacts.current.values()]);
    if (same(g.current, value)) return;
    g.current = value;
    tools.setDraft(value);
  }
  function end(e: PointerEvent<HTMLButtonElement>) {
    if (!contacts.current.has(e.pointerId)) return;
    move(e);
    contacts.current.delete(e.pointerId);
    const g = gesture.current;
    if (!contacts.current.size) tools.apply(g.current);
    else {
      g.initial = g.current;
      g.start = [...contacts.current.values()];
    }
  }
  function cancel(e: PointerEvent<HTMLButtonElement>) {
    if (!contacts.current.has(e.pointerId)) return;
    contacts.current.clear();
    tools.setDraft(null);
  }
  return (
    <div className={s.fabric} ref={surface}>
      <Proof source={project.source} local={project.local} placement={interactive ? centered : tools.live} />
      {interactive && <>
        <button className={s.handle} data-testid="lab-handle" disabled={tools.disabled}
          style={{ left, top, width: framePercent + "%" }}
          aria-label="Adjust portrait" aria-pressed={tools.selected} aria-describedby={description}
          onPointerDown={begin} onPointerMove={move} onPointerUp={end}
          onPointerCancel={cancel} onLostPointerCapture={cancel}
          onKeyDown={tools.keyboard} onClick={() => tools.select(true)} />
        <span id={description} className="sr-only">Drag or use arrow keys to move. Pinch or use plus and minus to zoom.
          Press Home to reset, Control Z to undo and Enter for Captain’s local controls.</span>
      </>}
    </div>
  );
}

function Assistant({ tools }: { tools: Tools }) {
  const [message, setMessage] = useState("Try “bigger”, “center” or “move left”.");
  function ask(text: string) {
    const suggestion = hint(text, tools.live);
    tools.apply(suggestion.next);
    setMessage(suggestion.message);
  }
  return (
    <form className={s.chat} onSubmit={e => {
      e.preventDefault();
      ask(String(new FormData(e.currentTarget).get("request") || ""));
      e.currentTarget.reset();
    }}>
      <div><b>Captain · Portrait selected</b>
        <button type="button" onClick={() => tools.select(false)} aria-label="Deselect portrait"><X size={18} /></button>
      </div>
      <p role="status">{message}</p>
      <div>
        <input data-testid="lab-chat" name="request" required maxLength={60} placeholder="Local commands only"
          aria-label="Ask Captain to adjust the selected portrait" />
        <button className="pp-btn" aria-label="Run local command"><ArrowUp size={18} /></button>
      </div>
    </form>
  );
}

export function Controls({ tools }: { tools: Tools }) {
  const { live, disabled } = tools;
  return (
    <fieldset className={s.controls} disabled={disabled}>
      <div className={s.toolbar}>
        <button data-testid="lab-enhance" aria-pressed={tools.enabled}
          onClick={() => { tools.enable(!tools.enabled); tools.select(false); tools.setDraft(null); }}>
          <MousePointer2 size={16} /> Drag {tools.enabled ? "on" : "off"}
        </button>
        <button data-testid="lab-undo" disabled={!tools.canUndo} onClick={tools.undo}><Undo2 size={16} /> Undo</button>
        <button data-testid="lab-reset" onClick={() => tools.apply(centered)}><RotateCcw size={16} /> Reset</button>
      </div>
      {(["scale", "x", "y"] as const).map(key => {
        const zoom = key === "scale";
        const label = zoom ? "Zoom" : key === "x" ? "Across" : "Down";
        return (
          <label key={key} className={s.slider}><span>{label}</span>
            <input data-testid={"lab-" + (zoom ? "zoom" : key)} aria-label={label} type="range"
              min={zoom ? 100 : -12} max={zoom ? 220 : 12} value={live[key]}
              onChange={e => tools.apply({ ...live, [key]: +e.currentTarget.value })} />
            <output>{live[key]}%</output>
          </label>
        );
      })}
      {tools.enabled && (tools.selected ? <Assistant tools={tools} /> :
        <button className={s.ask} onClick={() => tools.select(true)}>Select the portrait to ask Captain →</button>)}
    </fieldset>
  );
}
