"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { api } from "./client";

export type Mark = { x: number; y: number; type: string; asset: string };
const label = (p: Mark) =>
  p.type +
  " · " +
  (p.x < 430 ? "image left" : p.x > 570 ? "image right" : "center") +
  ", " +
  (p.y < 333 ? "upper third" : p.y < 667 ? "middle" : "lower third");
export default function CreativeMarks({
  source,
  src,
  marks,
  update,
}: {
  source: string;
  src: string;
  marks: Mark[];
  update?: (m: Mark[]) => void;
}) {
  const [type, choose] = useState("eye patch");
  const [aim, move] = useState({ x: 500, y: 500 });
  const [keyboard, show] = useState(false);
  const pick = (x: number, y: number) => {
    if (update && marks.length < 6)
      update([
        ...marks,
        {
          type,
          asset: source,
          x: Math.max(0, Math.min(1000, Math.round(x))),
          y: Math.max(0, Math.min(1000, Math.round(y))),
        },
      ]);
  };
  return (
    <details className="cr-markers">
      <summary>
        {update ? "Mark a special feature" : "Reference details"}{" "}
        {marks.length > 0 ? "· " + marks.length : ""}
      </summary>
      <div className="pp-stack">
        {update && (
          <>
            <p className="pp-muted">
              Pick a feature, then tap the photo or use the arrow keys and Enter. Left and right follow the
              picture. Pins are private design notes and won’t print.
            </p>
            <select aria-label="Feature type" value={type} onChange={(e) => choose(e.target.value)}>
              <option value="eye patch">Eye patch</option>
              <option value="nose">Nose marking</option>
              <option value="ear">Ear shape</option>
              <option value="coat">Coat marking</option>
            </select>
          </>
        )}
        <button
          type="button"
          className="cr-target"
          disabled={!update}
          aria-label="Place a feature marker on this reference"
          onBlur={() => show(false)}
          onKeyDown={(e) => {
            const diff: Record<string, [number, number]> = {
              ArrowLeft: [-25, 0],
              ArrowRight: [25, 0],
              ArrowUp: [0, -25],
              ArrowDown: [0, 25],
            };
            if (!diff[e.key]) return;
            e.preventDefault();
            show(true);
            const [x, y] = diff[e.key];
            move({ x: Math.max(0, Math.min(1000, aim.x + x)), y: Math.max(0, Math.min(1000, aim.y + y)) });
          }}
          onClick={(e) => {
            if (e.detail === 0) {
              pick(aim.x, aim.y);
              return;
            }
            show(false);
            const b = e.currentTarget.getBoundingClientRect();
            pick((1000 * (e.clientX - b.left)) / b.width, (1000 * (e.clientY - b.top)) / b.height);
          }}
        >
          <img src={src} alt="Your selected reference" draggable={false} />
          {marks.map((p, i) => (
            <span key={i} style={{ left: p.x / 10 + "%", top: p.y / 10 + "%" }}>
              {i + 1}
            </span>
          ))}
          {keyboard && (
            <span style={{ left: aim.x / 10 + "%", top: aim.y / 10 + "%", background: "var(--teal)" }}>
              +
            </span>
          )}
        </button>
        <div aria-live="polite">
          {marks.map((p, i) => (
            <div className="pp-row" key={i}>
              <small>
                {i + 1} · {label(p)}
              </small>
              {update && (
                <button
                  type="button"
                  className="pp-link"
                  onClick={() => update(marks.filter((_, n) => i !== n))}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {marks.length === 6 && <small>Six pins saved. Remove one to mark a new spot.</small>}
        </div>
      </div>
    </details>
  );
}

type BoxUsage = {
  orders: { id: string; version: number; current: boolean; tier: string; sides: number }[];
  drafts: { id: string; revision: number; tier: string }[];
};
export function CreativeBoxes({ jobId }: { jobId: string }) {
  const [boxes, store] = useState<BoxUsage | null>(null),
    [error, fail] = useState("");
  useEffect(() => {
    let alive = true;
    void api<BoxUsage>("creative.boxes", { id: jobId })
      .then((data) => {
        if (alive) store(data);
      })
      .catch((e) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [jobId]);
  if (error) return <p className="pp-error">{error}</p>;
  if (!boxes || (!boxes.orders.length && !boxes.drafts.length)) return null;
  return (
    <details>
      <summary>Gift boxes with this portrait · {boxes.orders.length + boxes.drafts.length}</summary>
      <div className="pp-stack">
        {boxes.orders.map((o) => (
          <a key={o.id + o.version} className="pp-link" href={"/orders/?id=" + o.id}>
            {o.tier} · #{o.id.slice(0, 6)} · {o.current ? "Signed" : "Earlier proof"} v{o.version} · {o.sides}{" "}
            {o.sides === 1 ? "side" : "sides"} ↗
          </a>
        ))}
        {boxes.drafts.map((d) => (
          <a key={d.id} className="pp-link" href={"/checkout/?draft=" + d.id}>
            {d.tier} · Draft #{d.id.slice(0, 6)} v{d.revision} ↗
          </a>
        ))}
      </div>
    </details>
  );
}
