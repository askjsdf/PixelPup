"use client";
import { useRef, useState } from "react";
import { facesOf, usd, type Preview, type Preset } from "@/server/system/commerceLayout";
import css from "@/app/checkout/commerce.module.css";

export const emptyAddress = {
  recipient: "",
  street: "",
  suite: "",
  city: "",
  state: "",
  zip: "",
  country: "US",
};
export type Destination = typeof emptyAddress;
export function AddressFields({
  value,
  onChange,
}: {
  value: Destination;
  onChange: (v: Destination) => void;
}) {
  return (
    <div className="pp-stack">
      <p className="pp-muted">
        Use a fictional street address in the contiguous US. No PO boxes. We won’t ship anything or save it to
        your address book.
      </p>
      <div className="pp-grid">
        {(
          [
            ["recipient", "Recipient"],
            ["street", "Street address"],
            ["suite", "Apartment or unit (optional)"],
            ["city", "City"],
            ["state", "State (two letters)"],
            ["zip", "ZIP code"],
          ] as [keyof Destination, string][]
        ).map(([key, title]) => (
          <label key={key} className="pp-field">
            {title}
            <input
              required={key !== "suite"}
              autoComplete="off"
              maxLength={key === "state" ? 2 : key === "zip" ? 10 : 100}
              value={value[key]}
              placeholder={key === "state" ? "CA" : key === "zip" ? "90210" : ""}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <p>
        United States · Practice Ground
        <br />
        <span className="pp-muted">
          2–4 days to make, 3–5 days in transit. $9.95 shipping and $4.00 practice tax.
        </span>
      </p>
    </div>
  );
}
export function Bill({ amounts: a }: { amounts: any }) {
  return (
    <>
      <div className={css.billing}>
        {(["price", "shipping", "tax", "total"] as const).map((k, i) => (
          <div key={k} className={css.bill}>
            <span>{["Gift box", "Shipping", "Practice tax", "Total · USD"][i]}</span>
            <strong>{usd(a[k])}</strong>
          </div>
        ))}
      </div>
      <span className="pp-muted">
        {a.route}. {a.gift} credits after payment, once per order. Printing is included. Digital masters are
        separate.
      </span>
    </>
  );
}
type SurfaceProps = {
  config: Preset;
  rows: Preview[];
  approvals?: Record<string, string>;
  onCheck?: (r: Preview, on: boolean) => void;
  onEdit?: (face: string) => void;
  old?: Preview[];
};
export function ProofGrid({ config, rows, approvals, onCheck, onEdit, old }: SurfaceProps) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState<Preview>();
  const faces = facesOf(config.skus);
  return (
    <>
      <div className={css.surface}>
        {rows.map((r) => {
          const f = faces.find((f) => f.key === r.key)!;
          const checked = approvals?.[r.key] === r.hash;
          const original = old?.find((p) => p.key === r.key);
          const changed = old && original?.hash !== r.hash;
          return (
            <section className={css.face} key={r.key} data-checked={checked}>
              <div className={css.space}>
                <strong>{f.label}</strong>
                <span className="pp-label">{f.side}</span>
              </div>
              <button
                className={css.imageButton}
                type="button"
                onClick={() => {
                  setZoom(r);
                  dlg.current?.showModal();
                }}
                aria-label={"Enlarge " + f.label + " " + f.side}
              >
                <img src={r.thumb} alt={f.label + " · " + f.side} />
              </button>
              <p className="pp-muted">
                {f.sku.material} · {f.sku.width} × {f.sku.height} mm
                <br />
                {f.note
                  ? "Card message · blank if empty"
                  : "Art " + r.asset.slice(0, 8) + " · " + r.dpi + " dpi"}
                <br />
                Print area {r.width} × {r.height} px
              </p>
              {old && <span className="pp-chip">{changed ? "Changed · compare views" : "Unchanged"}</span>}
              {r.error && <p className="pp-error">{r.error}</p>}
              {onCheck && (
                <label style={{ marginTop: "auto" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!!r.error}
                    onChange={(e) => onCheck(r, e.target.checked)}
                  />{" "}
                  I checked this side
                </label>
              )}
              {onEdit && (
                <button type="button" className="pp-link" onClick={() => onEdit(f.key)}>
                  Edit this side
                </button>
              )}
            </section>
          );
        })}
      </div>
      <dialog className={css.dialog} ref={dlg} aria-label="Enlarged proof">
        <div className={css.space}>
          <h3>{zoom?.key}</h3>
          <button type="button" className="pp-btn small" onClick={() => dlg.current?.close()}>
            Close
          </button>
        </div>
        {zoom && (
          <div className={old ? "pp-grid" : ""}>
            {old && (
              <div>
                <strong>Signed proof</strong>
                <img src={old.find((p) => p.key === zoom.key)?.thumb} alt="Original" />
              </div>
            )}
            <div>
              {old && <strong>New proof</strong>}
              <img src={zoom.thumb} alt="Private print proof" />
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
export async function shareSummary(rows: Preview[]) {
  const list = rows.filter((r) => !r.key.endsWith(".back"));
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = Math.ceil(list.length / 3) * 380 + 210;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fcf8eb";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#262a33";
  ctx.font = "bold 58px sans-serif";
  ctx.fillText("PixelPup  /  My gift box", 42, 90);
  ctx.font = "28px sans-serif";
  ctx.fillText("A design preview · not a production file", 44, 148);
  for (const [i, r] of list.entries()) {
    const picture = new Image();
    picture.src = r.thumb;
    await picture.decode();
    const scale = 330 / Math.max(picture.width, picture.height);
    const w = picture.width * scale,
      h = picture.height * scale;
    ctx.drawImage(
      picture,
      (i % 3) * 400 + (400 - w) / 2,
      180 + Math.floor(i / 3) * 380 + (380 - h) / 2,
      w,
      h,
    );
  }
  const a = document.createElement("a");
  a.download = "pixelpup-preview.png";
  a.href = canvas.toDataURL("image/png");
  a.click();
}
