"use client";
import { useState } from "react";
import { api } from "./client";
import SignIn from "./SignIn";
import "./shell.css";
export function StudioSave({
  name,
  image,
  tier,
  color,
}: {
  name: string;
  image?: string | null;
  tier: string;
  color: string;
}) {
  const [view, set] = useState<any>(),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const next = "/checkout/?tier=" + encodeURIComponent(tier) + "&color=" + encodeURIComponent(color);
  async function load() {
    try {
      set(await api("me"));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="pp-shell" style={{ minHeight: 0, background: "transparent", marginTop: 12 }}>
      {!image ? (
        <a className="pp-btn primary" href={next}>
          Build with my own photo ↗
        </a>
      ) : !view ? (
        <button className="pp-btn primary" onClick={load}>
          Use this photo in my box →
        </button>
      ) : !view.user ? (
        <SignIn onSigned={load} />
      ) : (
        <form
          className="pp-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            lock(true);
            fail("");
            const form = new FormData(e.currentTarget);
            try {
              const session = await api("me");
              if (session.user?.id !== view.user.id) throw Error("Account changed. Reopen your review.");
              const petId = form.get("pet") || (await api("pet.save", { name })).id;
              const asset = await api("photo.add", { petId, image, consent: true });
              location.assign(next + "&pet=" + petId + "&asset=" + asset.id);
            } catch (e) {
              fail((e as Error).message);
              lock(false);
            }
          }}
        >
          <select name="pet" aria-label="Save photo to">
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
            <input required type="checkbox" />I can save this cropped photo privately for {view.user.email}{" "}
            until I remove it.
          </label>
          <p className="pp-muted">
            Only the photo and box selection carry over. Check the artwork and write your card on the next
            page.
          </p>
          <button disabled={busy} className="pp-btn primary">
            Save & continue →
          </button>
        </form>
      )}
      {error && <p className="pp-error">{error}</p>}
    </div>
  );
}
