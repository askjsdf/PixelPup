"use client";
import { useState } from "react";
import { photoForBox } from "../../lib/photoForBox";
import type { PhotoCrop } from "../../types/studio";
import { api } from "./client";
import { uploadPhoto } from "./uploadPhoto";
import SignIn, { ResumeBuyer } from "./SignIn";
import "./shell.css";
export function StudioSave({
  name,
  image,
  crop,
  tier,
  color,
}: {
  name: string;
  image: File | null | undefined;
  crop?: PhotoCrop;
  tier: string;
  color: string;
}) {
  const [view, set] = useState<any>(),
    [busy, lock] = useState(false),
    [progress, setProgress] = useState<number>(),
    [selected, setSelected] = useState(""),
    [allowed, permit] = useState(false),
    [error, fail] = useState("");
  const next = "/checkout/?tier=" + encodeURIComponent(tier) + "&color=" + encodeURIComponent(color);
  async function load() {
    try {
      fail("");
      setSelected("");
      permit(false);
      setProgress(undefined);
      set(await api("me"));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="pp-shell" style={{ minHeight: 0, background: "transparent", marginTop: 12 }}>
      <ResumeBuyer />
      {image === undefined ? (
        <p role="status">Select your original photo again to save the full-size design.</p>
      ) : image === null ? (
        <a className="pp-btn primary" href={next}>
          Build with my own photo ↗
        </a>
      ) : !view ? (
        <button className="pp-btn primary" onClick={load}>
          Use this photo in my box →
        </button>
      ) : !view.user ? (
        <SignIn onSigned={load} onCancel={() => set(undefined)} />
      ) : (
        <form
          className="pp-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !allowed) return;
            lock(true);
            fail("");
            setProgress(0);
            try {
              const session = await api("me");
              if (session.user?.id !== view.user.id) {
                set(undefined);
                setSelected("");
                throw Error("Account changed. Review your photo again before saving.");
              }
              const source = await photoForBox(image, crop);
              let petId = selected;
              if (!petId) {
                petId = (await api("pet.save", { name })).id;
                // Keep the newly created profile selected after an interrupted transfer.
                set({ ...view, pets: [...view.pets, { id: petId, name }] });
                setSelected(petId);
              }
              const asset = await uploadPhoto({
                petId, image: source, consent: allowed,
                onProgress: (done, total) => setProgress(Math.round(100 * done / total)),
              });
              location.assign(next + "&pet=" + petId + "&asset=" + asset.id);
            } catch (e) {
              fail((e as Error).message);
              lock(false);
            }
          }}
        >
          <select name="pet" aria-label="Save photo to" disabled={busy} value={selected}
            onChange={(event) => { setSelected(event.target.value); permit(false); setProgress(undefined); fail(""); }}>
            <option value="">New profile · {name}</option>
            {view.pets
              .filter((p: any) => !p.archived)
              .map((p: any) => (
                <option value={p.id} key={p.id}>
                  {p.name} · {p.id.slice(0, 4)}
                </option>
              ))}
          </select>
          <label>
            <input required type="checkbox" disabled={busy} checked={allowed} onChange={e => permit(e.target.checked)} />I can save this {crop ? "crop" : "photo"} privately for {view.user.email}{" "}
            until I remove it from My pups. Unfinished uploads expire after 24 hours.
          </label>
          <p className="pp-muted">
            Only the photo and box selection carry over. Check the artwork and write your card on the next
            page.
          </p>
          <button disabled={busy || !allowed} className="pp-btn primary">
            {busy ? (progress === 100 ? "Saving…" : `Uploading ${progress}%`) : error ? "Retry & continue →" : "Save & continue →"}
          </button>
        </form>
      )}
      {error && <p className="pp-error" role="alert">{error}</p>}
    </div>
  );
}
