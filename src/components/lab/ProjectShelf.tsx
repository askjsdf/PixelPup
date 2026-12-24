"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import SignIn from "../system/SignIn";
import { api, ApiError } from "../system/client";
import { uploadPhoto } from "../system/uploadPhoto";
import { readPhoto } from "@/lib/lab/photo";
import type { Project } from "@/lib/lab/project";
import s from "./Lab.module.css";

type Style = "ink" | "wash";
type Head = { id: string; version: number; style: Style };
type Role = Head & { features: string; reusable: boolean };
type Brief = { id: string; name: string; revision: number; updated_at: string };
export type Saved = Brief & {
  user_id: string; target: Project["target"]; placement: Project["placement"];
  pet: string | null; pet_id: string | null; asset_id: string | null; previewId: string | null;
  kind: "photo" | "art" | null; style: string | null; referenceId: string | null;
  box_id: string | null; creative_id: string | null; role_id: string | null; roles: Role[]; heads: Head[];
};
type Library = {
  user: { id: string; email: string } | null;
  pets: { id: string; name: string; archived: boolean }[];
  assets: { id: string; label: string; pet_id: string; kind: string }[];
};
type Shelf = {
  rows: Brief[];
  legacy: { id: string; type: "box" | "creative"; title: string; review: boolean; pet_id: string }[];
};
export type Mode = "library" | "save" | "character";
type Props = {
  mode: Mode; saved: Saved | null; project: Project; file: File | null; entry: "photo" | "bandana";
  openId?: string; close: () => void; apply: (saved: Saved, local: string, warning?: string) => void;
};
const styleName = (key: Style) => key === "ink" ? "Ink drawing" : "Watercolor";
export const characterName = (role: Head) => styleName(role.style) + " · v" + role.version;
export const selectedRole = (p: Saved) => p.roles.find(r => r.id === p.role_id);

async function preview(key: string | null) {
  if (!key) return "";
  const response = await fetch("/api/asset/?id=" + encodeURIComponent(key), { cache: "no-store", credentials: "same-origin" });
  if (!response.ok) throw new Error("That image is unavailable. Check the project in My pups.");
  const blob = await response.blob();
  return readPhoto(new File([blob], "preview", { type: blob.type }));
}

export default function ProjectShelf({mode, saved, project, file, entry, close, apply, openId}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef("");
  const [profile, setProfile] = useState<Library | null>(null);
  const [shelf, setShelf] = useState<Shelf>({rows:[],legacy:[]});
  const [busy,setBusy] = useState(true);
  const [error,setError] = useState("");
  const [progress,setProgress] = useState("");
  const [name,setName] = useState(saved?.name || (project.target ? "My bandana" : "My portrait"));
  const [pet,setPet] = useState(saved?.pet_id ?? "");
  const [pup,setPup] = useState("");
  const [asset,setAsset] = useState(saved?.asset_id ?? "");
  const [consent,agree] = useState(false);
  const [latest,compare] = useState<Saved|null>(null);
  const [style,setStyle] = useState<Style>(saved && selectedRole(saved)?.style || "ink");
  const [features,describe] = useState(saved && selectedRole(saved)?.features || "");
  const [reuse,allow] = useState(false);
  const [roleId,select] = useState(saved?.role_id ?? "");
  const [reload,refresh] = useState(0);
  const styleHead = saved?.heads.find(r=>r.style===style);
  const sample = project.source === "art" || project.source === "photo";
  const items = profile?.assets.filter(a=>a.pet_id===pet) || [];
  const active = profile?.pets.filter(p=>!p.archived) || [];
  const previous = saved?.roles.find(r=>r.id===roleId);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    async function load() {
      setBusy(true);
      setError("");
      const user = await api<Library>("me");
      if (!active) return;
      if (saved && saved.user_id !== user.user?.id) {
        location.replace("/account/");
        return;
      }
      if (user.user && openId) {
        const p = await api<Saved>("project.get",{id:openId});
        const bytes = await preview(p.previewId);
        if (active) apply(p,bytes);
        return;
      }
      if (user.user && mode==="library") {
        const result = await api<Shelf>("project.list");
        if (active) setShelf(result);
      }
      if (active) setProfile(user);
    }
    load().catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  }, [reload, openId, mode, saved, apply]);

  async function run(work:()=>Promise<void>) {
    setBusy(true);
    setProgress("");
    setError("");
    try { await work(); }
    catch (e) {
      setError((e as Error).message);
      if (saved && e instanceof ApiError && e.status===409) {
        const current = await api<Saved>("project.get",{id:saved.id}).catch(()=>null);
        if (current) compare(current);
      }
    }
    finally { setBusy(false); setProgress(""); }
  }

  async function show(p:Saved,warning?:string) {
    const local = await preview(p.previewId);
    apply(p,local,warning);
  }

  function params() {
    return { name,entry,id:saved?.id,revision:saved?.revision,target:project.target,placement:project.placement,
      petId:pet,assetId:asset,roleId:saved?.asset_id===asset ? roleId : null,
      creativeId:saved?.creative_id,boxId:saved?.box_id };
  }
  async function save(action:"save"|"copy"|"overwrite") {
    const data = params();
    let warning = "";
    if (pet==="new") {
      data.petId=(await api("pet.save",{name:pup})).id;
      setProfile(l=>l && ({...l,pets:[...l.pets,{id:data.petId,name:pup,archived:false}]}));
      setPet(data.petId);
    }
    if (file) {
      const uploaded = await uploadPhoto({petId:data.petId,image:file,consent,
        onProgress:(n,total)=>setProgress("Uploading " + Math.round(n / total * 100) + "%")});
      data.assetId=uploaded.id;
      data.roleId=null;
      warning=uploaded.warning || "";
    }
    const p = await api<Saved>("project.save",{...data,createKey:request.current ||= crypto.randomUUID(),copy:action==="copy",overwrite:action==="overwrite",
      revision:action==="overwrite" ? latest?.revision : data.revision});
    if (file || (p.asset_id && p.asset_id===saved?.asset_id)) apply(p,project.local,warning);
    else await show(p,warning);
  }

  const allowSave = name.trim() && (!file || (pet && consent)) && (pet!=="new" || pup.trim());
  const stamp = (p: Brief) => "v"+p.revision+" · "+new Date(p.updated_at).toLocaleString("en-US",{dateStyle:"short",timeStyle:"short"});
  return (
    <dialog className={s.shelf} aria-label="My projects" ref={dialog}
      onCancel={(e)=>{e.preventDefault();if(!busy)close();}}>
      <div className={s.shelfHead}>
        <span className="pp-label">My projects · Private</span>
        <button type="button" disabled={busy} aria-label="Close projects" onClick={close}><X size={21}/></button>
      </div>
      {!profile && !error && <p role="status">Opening your library…</p>}
      {!profile && error && <button className="pp-link" onClick={()=>refresh(v=>v+1)}>Try again</button>}
      {profile && !profile.user && <SignIn onCancel={close} onSigned={()=>refresh(v=>v+1)}/>}
      {profile?.user && (
        <fieldset className={s.shelfFields} disabled={busy}>
          <p className="pp-muted">{profile.user.email}</p>
          {mode==="library" && <>
            <h2>Pick up where you left off.</h2>
            {!shelf.rows.length && !shelf.legacy.length && <p>Your first saved project will appear here.</p>}
            {shelf.rows.map(p=>
              <button className={s.record} key={p.id} onClick={()=>run(async()=>show(await api("project.get",{id:p.id})))}>
                <b>{p.name} · {p.id.slice(0,6)}</b><small>{stamp(p)}</small>
              </button>)}
            {shelf.legacy.length>0 && <h3>Earlier studio & box drafts</h3>}
            {shelf.legacy.map(d=>
              <button className={s.record} key={d.type+d.id} onClick={()=>run(async()=>{
                const row = await api("project.legacy",{type:d.type,id:d.id});
                if (!row.review) return show(row);
                setShelf(list=>({...list,legacy:list.legacy.map(x=>x===d?{...x,review:true}:x)}));
                throw new Error("The reference needs review. Your original draft is unchanged.");
              })}>
                <b>{profile.pets.find(p=>p.id===d.pet_id)?.name || "Archived"} · {d.title} · {d.id.slice(0,6)}</b>
                <small>{d.review ? "Needs review · Check again" : "Open as a project"}</small>
              </button>)}
          </>}
          {mode==="save" && <>
            <h2>{saved ? "Save your changes." : "Keep this idea."}</h2>
            {sample && <p>Captain is a sample. Only the layout will be saved. Add your own photo later.</p>}
            <label className="pp-field">Project name
              <input value={name} maxLength={60} onChange={e=>setName(e.target.value)}/>
            </label>
            {!sample && <label className="pp-field">Who’s the star?
              <select value={pet} disabled={!!saved?.pet_id} onChange={e=>{setPet(e.target.value);setAsset("");agree(false);}}>
                <option value="">{file?"Choose a pup":"I’ll choose later"}</option>
                {active.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id.slice(0,6)}</option>)}
                <option value="new">+ Add a pup</option>
              </select>
            </label>}
            {pet==="new" && <label className="pp-field">Pup’s name
              <input value={pup} maxLength={16} onChange={e=>setPup(e.target.value)}/>
            </label>}
            {pet && !file && items.length>0 && <label className="pp-field">Photo or artwork
              <select value={asset} onChange={e=>setAsset(e.target.value)}>
                <option value="">Choose later</option>
                {items.map(a=><option key={a.id} value={a.id}>{a.label} · {a.id.slice(0,6)}</option>)}
              </select>
            </label>}
            {file && <label className={s.check}>
              <input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>
              Save the original photo privately for this pup. No AI or public sharing.</label>}
            <p className="pp-muted">Open this project on another device with the same account. Saving uses no credits.</p>
            <div className="pp-row">
              <button className="pp-btn primary" disabled={!allowSave || !!latest} onClick={()=>run(()=>save("save"))}>
                {busy ? progress || "Saving…" : "Save project"}
              </button>
              {saved && <button className="pp-link" disabled={!allowSave} onClick={()=>run(()=>save("copy"))}>Save a copy</button>}
            </div>
          </>}
          {mode==="character" && saved && <>
            <h2>{saved.pet}’s character notes.</h2>
            <p>Save the details that make your pup unique. The preview keeps the original image until you create artwork.</p>
            {saved.roles.length>0 && <>
              <label className="pp-field">Use a saved version
                <select value={roleId} onChange={e=>select(e.target.value)}>
                  <option value="">No character selected</option>
                  {saved.roles.map(r=><option key={r.id} value={r.id}>{characterName(r)}</option>)}
                </select>
              </label>
              {previous && <p>{previous.features} · {previous.reusable?"Reusable in Studio":"Private notes"}</p>}
              <div className="pp-row">
                <button className="pp-btn small" disabled={roleId===saved.role_id || !!latest}
                  onClick={()=>run(async()=>show(await api("project.save",params())))}>Use this version</button>
                {previous?.reusable && <button className="pp-link" onClick={()=>run(async()=>{
                  await api("project.revoke",{roleId});
                  await show(await api("project.get",{id:saved.id}),"Studio reuse turned off.");
                })}>Turn off Studio reuse</button>}
              </div>
            </>}
            <label className="pp-field">Make a new version
              <select value={style} onChange={e=>setStyle(e.target.value as Style)}>
                <option value="ink">Ink drawing</option><option value="wash">Watercolor</option>
              </select>
            </label>
            <label className="pp-field">Features to keep
              <textarea rows={3} value={features} maxLength={200} placeholder="Dark patch over the left eye, one floppy ear"
                onChange={e=>describe(e.target.value)}/>
            </label>
            <label className={s.check}><input type="checkbox" checked={reuse} onChange={e=>allow(e.target.checked)}/>
              Let me reuse this version in Studio. Sending to AI still needs separate permission.</label>
            <button className="pp-btn primary" disabled={!features.trim() || !!latest}
              onClick={()=>run(async()=>show(await api("project.role",{id:saved.id,revision:saved.revision,
                confirmed:true,features,style,parentId:styleHead?.id,reusable:reuse})))}>
              Confirm {styleName(style)} v{(styleHead?.version ?? 0)+1}
            </button>
          </>}
          {latest && <div className={s.conflict}>
            <p><b>Latest · {latest.name}</b><br/>{stamp(latest)} · {latest.target || "Portrait"} · {latest.placement.scale}%</p>
            <button className="pp-btn small" onClick={()=>run(()=>show(latest))}>Open latest</button>
            {mode==="save" && <button className="pp-link" disabled={!allowSave} onClick={()=>{
              if(window.confirm("Replace revision "+latest.revision+" with your changes? Signed orders stay unchanged.")) void run(()=>save("overwrite"));
            }}>Replace this revision</button>}
          </div>}
        </fieldset>
      )}
      {error && <p role="alert" className={s.error}>{error}</p>}
    </dialog>
  );
}
