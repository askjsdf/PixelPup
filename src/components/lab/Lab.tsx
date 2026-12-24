"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ImagePlus, LockKeyhole, Trash2 } from "lucide-react";
import {
  bandanaSVG, blank, picture, restoreProject, sample, storageKey, suggest, type Project,
} from "@/lib/lab/project";
import { readPhoto } from "@/lib/lab/photo";
import s from "./Lab.module.css";

export default function Lab() {
  const [project, setProject] = useState<Project>(blank);
  const [status, setStatus] = useState("Opening local draft…");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const upload = useRef<HTMLInputElement>(null);
  const { target, source, placement, local } = project;
  const url = picture(project);
  const suggestion = suggest(project);

  useEffect(() => {
    try {
      const saved = restoreProject(localStorage.getItem(storageKey));
      setProject(saved);
      setStatus(saved === blank ? "This browser only" : "Restored on this device");
    } catch {
      setStatus("Storage blocked · changes won’t be saved");
    }
  }, []);

  function change(patch: Partial<Project>) {
    const next = { ...project, ...patch };
    setProject(next);
    setError("");
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStatus("Saved in this browser");
    } catch {
      setStatus("Not saved · check browser storage");
    }
  }

  async function load(file: File) {
    setBusy(true);
    try {
      change({ source: "local", local: await readPhoto(file) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try another photo.");
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    if (local && !window.confirm("Remove your photo and this draft from this browser?")) return;
    setProject(blank);
    setError("");
    try {
      localStorage.removeItem(storageKey);
      setStatus("Local draft cleared");
    } catch {
      setStatus("Couldn’t clear storage · check browser settings");
    }
  }

  return (
    <section className={s.lab} aria-label="Bandana Lab">
      <div className={s.heading}>
        <div>
          <div className="pp-label">Bandana Lab / Local rehearsal</div>
          <h1>Make your pup the star<span>.</span></h1>
        </div>
        <div className={s.status}>
          <LockKeyhole size={15} /><span role="status">{status}</span>
          <button disabled={busy} data-testid="lab-clear" onClick={clear}>
            <Trash2 size={15} /> Clear draft
          </button>
        </div>
      </div>

      <div className={s.desk}>
        <div className={s.board} data-testid="lab-preview" data-target={target || "none"} data-source={source || "none"}>
          <div className={s.legend}>
            <b>{target ? "Bandana" : "Portrait"}</b>
            <span>{!source ? target ? "Blank template" : "Sample photo" : source === "local" ? "My photo" :
              source === "photo" ? "Sample photo" : "Sample art"}</span>
          </div>
          {target ? (
            <div className={s.fabric}>
              <div className={s.triangle} role="img" aria-label="Bandana front preview"
                dangerouslySetInnerHTML={{ __html: bandanaSVG(project) }} />
            </div>
          ) : (
            <figure className={s.print}>
              <img src={url || sample.photo} alt={source === "local" ? "Your dog" : "Captain, the sample pup"} />
              <figcaption>{source === "local" ? "My little star!" : "Captain"}</figcaption>
            </figure>
          )}
          <p className={s.tagline}>{target ? "Front view · 240 × 150 mm" : "One photo, so many possibilities."}</p>
        </div>

        <div className={s.panel}>
          <div>
            <h2>{source ? "Your preview" : "Where to start?"}</h2>
            <div className={s.tabs} role="group" aria-label="Preview target">
              <button disabled={busy} data-testid="lab-photo" aria-pressed={!target} onClick={() => change({ target: null })}>
                {source ? "Portrait" : "Photo first"}
              </button>
              <button disabled={busy} data-testid="lab-bandana" aria-pressed={!!target} onClick={() => change({ target: "bandana" })}>
                {source ? "Bandana" : "Bandana first"}
              </button>
            </div>
          </div>

          <div className={s.tip} data-action={suggestion.action}>
            <img src="/captain/portrait.webp" alt="" />
            <div><b>Captain · Mock tip</b><p>{suggestion.text}</p></div>
          </div>

          <fieldset disabled={busy}>
            <legend>Try Captain’s samples</legend>
            <div className={s.samples}>
              {(["photo", "art"] as const).map((key) => (
                <button key={key} data-testid={key === "photo" ? "lab-captain" : "lab-art"}
                  onClick={() => change({ source: key })} aria-pressed={source === key}>
                  <img src={sample[key]} alt="" />
                  {key === "photo" ? "Photo" : "Ink drawing"}
                  {source === key && <Check size={17} />}
                </button>
              ))}
            </div>
            <div className={s.local}>
              {local && <button onClick={() => change({ source: "local" })} aria-pressed={source === "local"}>
                <img src={local} alt="" /> My photo {source === "local" && <Check size={17} />}
              </button>}
              <button onClick={() => upload.current?.click()}><ImagePlus size={19} />
                {busy ? "Opening photo…" : local ? "Replace" : "Use my photo"}
              </button>
              <input ref={upload} type="file" data-testid="lab-upload" aria-label="Add a photo"
                accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void load(file);
                }} />
            </div>
            {error && <p className={s.error} role="alert">{error}</p>}
            <p className={s.note}>A small copy stays in this browser until you clear the draft. No cloud AI, credits or orders.</p>
          </fieldset>

          {source && (!target ? (
            <button className="pp-btn primary" disabled={busy} onClick={() => change({ target: "bandana" })}>
              Try on a bandana <ArrowRight size={18} />
            </button>
          ) : (
            <label className={s.slider}>Zoom
              <input data-testid="lab-zoom" type="range" min="100" max="220" value={placement.scale} disabled={busy}
                onChange={e => change({ placement: { ...placement, scale: +e.currentTarget.value } })} />
              <output>{placement.scale}%</output>
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}
