"use client";
import { useState, type CSSProperties } from "react";
import {
  bindings,
  type Preview,
  artwork,
  facesOf,
  proofSVG,
  geometry,
  tones,
  usd,
  type Design,
  type Preset,
  type Box,
  type Stock,
  type Layer,
} from "@/server/system/commerceLayout";
import css from "@/app/checkout/commerce.module.css";

const palette: Record<string, string> = {
  coral: "#dd503e",
  slate: "#282c37",
  oat: "#e6d9c6",
  blush: "#f6b4a8",
};
type Photo = { id: string; previewId: string; label: string; kind: string };
type Options = {
  cfg: Preset;
  catalog: { boxes: Box[]; skus: Stock[] };
  design: Design;
  photos: Photo[];
  name: string;
  face: string;
  onFace: (key: string) => void;
  replace: boolean;
  onPending: (value: boolean) => void;
  proofs?: Preview[];
  approvals: Record<string, string>;
  onChange: (d: Design) => void;
  onTier: (b: Box) => void;
  onUndo?: () => void;
};
const image = (p?: Photo) => (p ? "/api/asset/?id=" + encodeURIComponent(p.previewId) : "");
export function Editor({
  cfg,
  catalog,
  design: d,
  photos,
  name,
  face,
  onFace,
  replace,
  onPending,
  proofs,
  approvals,
  onChange,
  onTier,
  onUndo,
}: Options) {
  const [open, setOpen] = useState(true);
  const [angle, setAngle] = useState(-6);
  const [guide, setGuide] = useState(true);
  const [pending, setPending] = useState("");
  const [zoom, setZoom] = useState(false);
  const box = cfg.box,
    faces = facesOf(cfg.skus);
  const pieces = faces.filter((f) => f.side === f.sku.faces[0]);
  const current = faces.find((f) => f.key === face);
  const layer = d.faces[face] || {};
  const main = photos.find((x) => x.id === d.main);
  const update = (patch: Partial<Design>) => onChange({ ...d, ...patch });
  const change = (patch: Layer, reset = false) =>
    update({ faces: { ...d.faces, [face]: reset ? {} : { ...layer, ...patch } } });
  const active = (key: string) => {
    if (pending && pending !== d.main) {
      if (!confirm("Keep the original box portrait?")) return;
      setPending("");
      onPending(false);
    }
    setZoom(false);
    onFace(key);
  };
  const source = (key: string) => image(photos.find((p) => p.id === key));
  const options = photos.map((p) => (
    <option key={p.id} value={p.id}>
      {p.label} · {p.id.slice(0, 6)}
    </option>
  ));
  const bound = bindings(d, faces),
    changed = bound.filter((b) => b.usesMain);
  const linked = bound.find((b) => b.face.piece === current?.piece);
  return (
    <div className={css.builder}>
      <section className={css.sticky}>
        <div className={css.scene}>
          <div className={css.space}>
            <span className={css.scrawl}>For {name}</span>
            <div className={css.toggle}>
              <button type="button" aria-pressed={!face} onClick={() => active("")}>
                Box
              </button>
              <button type="button" aria-pressed={!!face} onClick={() => active(face || faces[0].key)}>
                Flat art
              </button>
            </div>
          </div>
          <div className={css.preview} style={zoom ? { overflow: "auto" } : undefined}>
            {current ? (
              <div
                className={css.print}
                style={
                  zoom
                    ? { width: "150%", height: "150%", justifySelf: "start", alignSelf: "start" }
                    : undefined
                }
                dangerouslySetInnerHTML={{
                  __html: proofSVG(current, d, name, source(artwork(d, current)), guide ? "safe" : "plate"),
                }}
              />
            ) : (
              <div
                className={css.pack}
                style={
                  {
                    "--box": palette[d.color],
                    transform: "rotateX(30deg) rotateZ(" + angle + "deg)",
                  } as CSSProperties
                }
              >
                <div
                  className={css.tray}
                  style={{
                    gridTemplateColumns:
                      "repeat(" + Math.max(3, Math.ceil(Math.sqrt(pieces.length))) + ",minmax(0,1fr))",
                  }}
                >
                  {pieces.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      disabled={!open}
                      aria-label={"Edit " + f.label}
                      title={f.label}
                      onClick={() => active(f.key)}
                      dangerouslySetInnerHTML={{ __html: proofSVG(f, d, name, source(artwork(d, f))) }}
                    />
                  ))}
                </div>
                <div className={css.boxLid + " " + (open ? css.open : "")}>
                  <span>For {name}</span>
                </div>
              </div>
            )}
          </div>
          <div className={css.controls}>
            {current ? (
              <>
                <button className="pp-btn small" onClick={() => setZoom(!zoom)}>
                  {zoom ? "Fit art" : "Zoom in"}
                </button>
                <label>
                  <input type="checkbox" checked={guide} onChange={() => setGuide(!guide)} />
                  Print guides
                </label>
              </>
            ) : (
              <>
                <button className="pp-btn small" onClick={() => setOpen(!open)}>
                  {open ? "Close box" : "Open box"}
                </button>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                  Rotate{" "}
                  <input
                    type="range"
                    min="-32"
                    max="32"
                    value={angle}
                    onChange={(e) => setAngle(+e.target.value)}
                  />
                </label>
              </>
            )}
          </div>
        </div>
        <p className="pp-muted">
          {current
            ? guide
              ? "Keep your pup inside the dotted line. The pink line marks the cut."
              : "This layout preview may differ slightly from the final proof."
            : "Tap a gift to edit it. This is a layout model. Check each flat proof for print placement."}
        </p>
        <div className={css.pieces}>
          {bound.map(({ face: f, sides, custom, usesMain }) => {
            const checked = sides.filter((x) =>
              proofs?.some((p) => p.key === x.key && approvals[x.key] === p.hash && !p.error),
            ).length;
            const errors = sides.filter(
              (x) => (!x.note && !source(artwork(d, x))) || proofs?.some((p) => p.key === x.key && p.error),
            ).length;
            const ref = artwork(d, f),
              src = source(ref);
            return (
              <button
                key={f.piece}
                type="button"
                aria-pressed={current?.piece === f.piece}
                onClick={() => active(f.key)}
              >
                {src ? <img src={src} alt="" /> : <span>Replace art</span>}
                {f.label}
                <span style={{ fontWeight: 500 }}>
                  {custom ? (usesMain ? "Mixed art" : "Independent") : "Follows box"}
                </span>
                <span>
                  {ref.slice(0, 6)} · {checked}/{sides.length}
                </span>
                {errors > 0 && <span style={{ color: "#a33121" }}>{errors} to fix</span>}
              </button>
            );
          })}
        </div>
      </section>
      <section className="pp-stack">
        <div className={css.space}>
          <h2>{current ? current.label : "Make it yours"}</h2>
          <button type="button" className="pp-link" disabled={!onUndo} onClick={onUndo}>
            Undo last edit
          </button>
        </div>
        {current ? (
          <>
            <div className={css.space}>
              <div className={css.toggle}>
                {faces
                  .filter((f) => f.piece === current.piece)
                  .map((f) => (
                    <button key={f.key} aria-pressed={f.key === face} onClick={() => active(f.key)}>
                      {f.side}
                    </button>
                  ))}
              </div>
              <button className="pp-link" onClick={() => active("")}>
                Back to box
              </button>
            </div>
            <p className="pp-muted">
              {current.sku.material} · {current.sku.width} × {current.sku.height} mm · {current.sku.dpi} dpi ·
              template v{current.sku.version}
            </p>
            {current.note ? (
              <label className="pp-field">
                Card message (optional)
                <textarea
                  value={d.note}
                  rows={5}
                  maxLength={140}
                  placeholder={
                    d.tier === "memorial" ? "Share a memory" : "Leave blank for a handwritten note"
                  }
                  onChange={(e) => update({ note: e.target.value })}
                />
                <span className="pp-muted">
                  {d.note.length} / 140 · seven printed lines max. Check spelling and line breaks on your
                  proof.
                </span>
              </label>
            ) : (
              <>
                <label className="pp-field">
                  Art for this gift
                  <select
                    value={d.items[current.piece] || ""}
                    onChange={(e) => {
                      if (
                        !e.target.value &&
                        !confirm(
                          "Use the box portrait for " +
                            (linked?.follows.map((f) => f.side).join(", ") || "this gift") +
                            "? Side overrides are preserved.",
                        )
                      )
                        return;
                      update({ items: { ...d.items, [current.piece]: e.target.value } });
                    }}
                  >
                    {d.items[current.piece] && !source(d.items[current.piece]) && (
                      <option value={d.items[current.piece]}>Replace expired art</option>
                    )}
                    <option value="">Follow box portrait</option>
                    {options}
                  </select>
                </label>
                <details>
                  <summary>Override this side only</summary>
                  <select
                    aria-label="Art for this side"
                    value={layer.asset || ""}
                    onChange={(e) => {
                      if (e.target.value || confirm("Use the gift portrait on this side?"))
                        change({ asset: e.target.value });
                    }}
                  >
                    {layer.asset && !source(layer.asset) && (
                      <option value={layer.asset}>Replace expired art</option>
                    )}
                    <option value="">Follow gift</option>
                    {options}
                  </select>
                </details>
                {geometry(current, d).withName && (
                  <label className="pp-field">
                    Printed name
                    <input
                      value={layer.title ?? name}
                      maxLength={16}
                      onChange={(e) => change({ title: e.target.value })}
                    />
                  </label>
                )}
                {(["x", "y", "scale"] as const).map((k, i) => {
                  const min = i === 2 ? 100 : -12,
                    max = i === 2 ? 220 : 12,
                    v = layer[k] ?? (i === 2 ? 100 : 0);
                  return (
                    <label className={css.slider} key={k}>
                      {["Across", "Vertical", "Zoom"][i]}
                      <input
                        type="range"
                        min={min}
                        max={max}
                        value={v}
                        onChange={(e) => change({ [k]: Number(e.target.value) })}
                      />
                      <span>{v}%</span>
                    </label>
                  );
                })}
                <div className="pp-row">
                  <button className="pp-btn small" onClick={() => change({ x: 0, y: 0 })}>
                    Center
                  </button>
                  <button className="pp-link" onClick={() => change({}, true)}>
                    Reset this side
                  </button>
                </div>
              </>
            )}
            <div className="pp-label">Background</div>
            <div className="pp-row">
              {tones.map((t, i) => (
                <button
                  key={t}
                  className={css.dot}
                  aria-label={["Cream", "Mint", "Peach", "Lemon", "Sky", "Blush"][i]}
                  aria-pressed={(layer.background || tones[0]) === t}
                  style={{ background: t }}
                  onClick={() => change({ background: t })}
                />
              ))}
            </div>
            {current.sku.key === "bandana" && (
              <p className="pp-muted">Keep the portrait above the pointed fold.</p>
            )}
            {current.sku.key === "pillow" && (
              <p className="pp-muted">
                Photo-frame template. The rehearsal doesn’t simulate the final sewn edge.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="pp-row">
              {main && (
                <img
                  className={css.swatch}
                  src={image(main)}
                  alt="Box portrait"
                  style={{ width: 78, height: 78 }}
                />
              )}
              <label className="pp-field" style={{ flex: 1 }}>
                Box portrait
                <select
                  value={pending || d.main}
                  onChange={(e) => {
                    setPending(e.target.value);
                    onPending(e.target.value !== d.main);
                  }}
                >
                  {!main && <option value={d.main}>Replace expired picture</option>}
                  {options}
                </select>
              </label>
            </div>
            {pending && pending !== d.main && (
              <div className="pp-strip pp-stack">
                <p>
                  This changes {changed.length} gifts. {changed.map((b) => b.face.label).join(", ")}.
                  Independent sides stay in place.
                </p>
                <div className="pp-row">
                  <button
                    className="pp-btn small"
                    onClick={() => {
                      update({ main: pending });
                      setPending("");
                      onPending(false);
                    }}
                  >
                    Apply to box
                  </button>
                  <button
                    className="pp-link"
                    onClick={() => {
                      setPending("");
                      onPending(false);
                    }}
                  >
                    Keep original
                  </button>
                </div>
              </div>
            )}
            <div className={css.space}>
              <strong>Box color · {d.color}</strong>
              <div className="pp-row">
                {box.colors.map((k) => (
                  <button
                    className={css.dot}
                    aria-label={k}
                    aria-pressed={d.color === k}
                    key={k}
                    style={{ background: palette[k] }}
                    onClick={() => update({ color: k })}
                  />
                ))}
              </div>
            </div>
            <div className="pp-label">Choose your box</div>
            {catalog.boxes
              .filter((b) => !replace || b.tier === d.tier)
              .map((b) => {
                const skus = b.items.map((k) => catalog.skus.find((s) => s.key === k)!);
                return (
                  <button
                    type="button"
                    key={b.tier}
                    disabled={!!pending && pending !== d.main}
                    aria-pressed={d.tier === b.tier}
                    className={css.option}
                    onClick={() => b.tier !== d.tier && onTier(b)}
                  >
                    <div className={css.space}>
                      <strong>{b.name}</strong>
                      <strong>{usd(b.price)}</strong>
                    </div>
                    <span className="pp-muted">
                      {skus.reduce((a, s) => a + s.qty, 0)} pieces · {skus.map((s) => s.name).join(", ")}
                      {!b.enabled ? " · Preview only" : ""}
                    </span>
                  </button>
                );
              })}
            {faces.some((f) => f.note) && (
              <button
                className="pp-link"
                style={{ alignSelf: "start" }}
                onClick={() => active(faces.find((f) => f.note)!.key)}
              >
                {d.note ? "Review card message" : "Add a card message"} →
              </button>
            )}
            <p className="pp-muted">
              Practice checkout for the contiguous US. Shipping and tax are added after review. No credits
              required.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
