"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ImagePlus, LockKeyhole, Trash2, FolderOpen, Save } from "lucide-react";
import {
  blank, picture, restoreProject, sample, storageKey, suggest, type Project,
} from "@/lib/lab/project";
import { readPhoto } from "@/lib/lab/photo";
import { Canvas, Controls, useCanvas } from "./Canvas";
import ProjectShelf, { characterName, selectedRole, type Mode, type Saved } from "./ProjectShelf";
import s from "./Lab.module.css";

const accounts = process.env.NEXT_PUBLIC_PP_SYSTEM === "yes";

export default function Lab() {
  const [project, setProject] = useState<Project>(blank);
  const [status, setStatus] = useState("Opening local draft…");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [openId, setOpenId] = useState("");
  const [dirty, mark] = useState(false);
  const [notice, inform] = useState("");
  const file = useRef<File | null>(null);
  const entry = useRef<"bandana" | "photo" | null>(null);
  const role = saved && selectedRole(saved);
  const art = saved?.kind==="art" && !file.current;
  const upload = useRef<HTMLInputElement>(null);
  const { target, source, placement, local } = project;
  const tools = useCanvas(placement, next => change({ placement: next }), busy);
  const url = picture(project);
  const suggestion = suggest(project);

  useEffect(() => {
    const key = new URLSearchParams(location.search).get("project");
    if (accounts && key) {
      setOpenId(key);
      setMode("library");
      setStatus("Opening project…");
      return;
    }
    try {
      const draft = restoreProject(localStorage.getItem(storageKey));
      if (draft.local) {
        // S1 kept an anonymous thumbnail. Its owner is unknown. Retain the layout
        // without revealing it to another account or uploading it as an original.
        setProject({...draft,local:"",source:null});
        setStatus("Layout restored · choose the original photo again");
      } else {
        setProject(draft);
        setStatus(draft === blank ? "This browser only" : "Restored on this device");
      }
    } catch {
      setStatus("Storage blocked · changes won’t be saved");
    }
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const confirmExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", confirmExit);
    return () => window.removeEventListener("beforeunload", confirmExit);
  }, [dirty]);

  function detach() {
    tools.resetTools();
    file.current = null;
    entry.current = null;
    setSaved(null);
    mark(false);
    inform("");
    setError("");
    if (new URLSearchParams(location.search).has("project")) history.replaceState(null,"","/lab/");
  }

  function change(patch: Partial<Project>) {
    if ("source" in patch || "target" in patch) tools.resetTools();
    entry.current ??= patch.target === "bandana" ? "bandana" : "photo";
    const next = { ...project, ...patch };
    setProject(next);
    setError("");
    inform("");
    if (saved || next.local) {
      mark(true);
      setStatus(saved ? "Unsaved changes" : "Photo stays in this tab");
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStatus("Saved in this browser");
    } catch {
      setStatus("Not saved · check browser storage");
    }
  }

  function trySample(key: "photo" | "art") {
    if (dirty && !window.confirm("Leave your unsaved changes and try Captain?")) return;
    if (local || saved) detach();
    const next = { ...blank, target, source:key };
    setProject(next);
    setError("");
    tools.resetTools();
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setStatus("Saved in this browser");
    } catch { setStatus("This browser only"); }
  }

  async function load(original: File) {
    setBusy(true);
    try {
      const local = await readPhoto(original);
      file.current = original;
      change({ source: "local", local });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Try another photo.");
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    detach();
    setProject(blank);
    try {
      localStorage.removeItem(storageKey);
      setStatus("Local draft cleared");
    } catch {
      setStatus("Couldn’t clear storage · check browser settings");
    }
  }

  function closeShelf() {
    if (openId) {
      history.replaceState(null,"","/lab/");
      setStatus("This browser only");
      setOpenId("");
    }
    setMode(null);
  }

  function apply(p: Saved, local: string, warning = "") {
    tools.resetTools();
    file.current = null;
    setSaved(p);
    setProject({ ...blank, source:local ? "local" : null, local, target:p.target, placement:p.placement });
    setError("");
    mark(false);
    setMode(null);
    setOpenId("");
    setStatus("Saved · version " + p.revision);
    inform(warning);
    history.replaceState(null,"","/lab/?project="+encodeURIComponent(p.id));
  }

  return (
    <section className={s.lab} aria-label="Bandana Lab">
      <div className={s.heading}>
        <div>
          <div className="pp-label">Bandana Lab / {saved?.name || "Local rehearsal"}</div>
          <h1>Make your pup the star<span>.</span></h1>
        </div>
        <div className={s.status}>
          <LockKeyhole size={15} /><span role="status">{status}</span>
          <button disabled={busy} data-testid="lab-clear" onClick={clear}>
            <Trash2 size={15} /> {saved ? "Close project" : "Clear draft"}
          </button>
        </div>
      </div>

      <div className={s.desk}>
        <div className={s.board} data-testid="lab-preview" data-target={target || "none"} data-source={source || "none"}>
          <div className={s.legend}>
            <b>{target ? "Bandana" : "Portrait"}</b>
            <span>{!source ? target ? "Blank template" : "Sample photo" : source === "local" ? art ? "My artwork" : "My photo" :
              source === "photo" ? "Sample photo" : "Sample art"}</span>
          </div>
          {target ? (
            <Canvas project={project} tools={tools} />
          ) : (
            <figure className={s.print}>
              <img src={url || sample.photo} alt={source === "local" ? "Your dog" : "Captain, the sample pup"} />
              <figcaption>{source === "local" ? saved?.pet || "My little star!" : "Captain"}</figcaption>
            </figure>
          )}
          <p className={s.tagline}>{target ? source && tools.enabled ? "Drag the portrait · Pinch to zoom" : "Front view · 240 × 150 mm" : "One photo, so many possibilities."}</p>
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

          {source && target && <Controls tools={tools} />}

          <div className={s.tip} data-action={suggestion.action}>
            <img src="/captain/portrait.webp" alt="" />
            <div><b>Captain · Mock tip</b><p>{suggestion.text}</p></div>
          </div>

          <fieldset disabled={busy}>
            <legend>Try Captain’s samples</legend>
            <div className={s.samples}>
              {(["photo", "art"] as const).map((key) => (
                <button key={key} data-testid={key === "photo" ? "lab-captain" : "lab-art"}
                  onClick={() => trySample(key)} aria-pressed={source === key}>
                  <img src={sample[key]} alt="" />
                  {key === "photo" ? "Photo" : "Ink drawing"}
                  {source === key && <Check size={17} />}
                </button>
              ))}
            </div>
            <div className={s.local}>
              {local && <button onClick={() => change({ source: "local" })} aria-pressed={source === "local"}>
                <img src={local} alt="" /> {art ? "My artwork" : "My photo"} {source === "local" && <Check size={17} />}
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
            <p className={s.note}>{accounts ? "Photos stay in this tab until you save. No AI, credits or orders." : "Photos stay in this tab. No AI, credits or orders."}</p>
          </fieldset>

          {source && !target && (
            <button className="pp-btn primary" disabled={busy} onClick={() => change({ target: "bandana" })}>
              Try on a bandana <ArrowRight size={18} />
            </button>
          )}
          {accounts && <div className={s.actions}>
            <button className="pp-btn primary" data-testid="lab-save" disabled={busy} onClick={()=>setMode("save")}>
              <Save size={17}/>{saved ? "Save changes" : "Save my project"}
            </button>
            <button className="pp-link" data-testid="lab-open" disabled={busy} onClick={()=>{
              if (!dirty || window.confirm("Open another project and discard unsaved changes?")) setMode("library");
            }}><FolderOpen size={17}/> My projects</button>
            {notice && <p className="pp-muted" role="status">{notice}</p>}
            {saved && !dirty && <div className={s.bound}>
              <b>{saved.pet || "Pup to be chosen"} · {saved.id.slice(0,6)}</b>
              {role && <p>{characterName(role)} · {role.features}</p>}
              <div className="pp-row">
                {saved.kind === "photo" && <button className="pp-link" data-testid="lab-character" onClick={()=>setMode("character")}>
                  {role ? "Character versions" : "Add character notes"}</button>}
                {saved.asset_id && <a className="pp-link" href={"/create/?"+new URLSearchParams({
                  asset:saved.asset_id,pet:saved.pet_id!,ref:saved.id,
                  ...(role?.reusable && saved.kind==="photo" ? {role:role.id} : {}),
                })}>Make art</a>}
                {saved.asset_id && <a className="pp-link" href={"/checkout/?"+new URLSearchParams({asset:saved.asset_id,pet:saved.pet_id!,ref:saved.id})}>Start a box</a>}
                {saved.creative_id && <a className="pp-link" href={"/create/?project="+saved.creative_id}>Studio draft</a>}
                {saved.box_id && <a className="pp-link" href={"/checkout/?draft="+saved.box_id}>Box draft</a>}
              </div>
            </div>}
          </div>}
        </div>
      </div>
      {mode && <ProjectShelf mode={mode} key={mode} saved={saved} project={project}
        file={file.current} entry={entry.current ?? (target ? "bandana" : "photo")}
        openId={openId} close={closeShelf} apply={apply}/>}
    </section>
  );
}
