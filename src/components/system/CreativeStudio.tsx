"use client";
/* eslint-disable @next/next/no-img-element */
import SignIn from "./SignIn";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Images,
  LoaderCircle,
  Palette,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Sticker,
  Upload,
} from "lucide-react";
import { api, dataUrl } from "./client";
import { uploadPhoto } from "./uploadPhoto";
import { validatePhoto, photoLimit } from "../../lib/validatePhoto";
import CreativeMarks, { CreativeBoxes, type Mark } from "./CreativeMarks";

type Data = Record<string, any>;
type Kind = "portrait" | "stickers";
const styles = [
  ["club", "Varsity", "#104833", "#fcf0cb", "#b5de22"],
  ["graphic", "Night Ink", "#1734a5", "#e7ecff", "#7fb4ff"],
  ["pop", "Pop Check", "#a52416", "#ffe8cb", "#ff7659"],
  ["wash", "Watercolor", "#235a6e", "#dcf3ff", "#e697b7"],
];
const packs = {
  fetch: ["Heard it!", "On my way", "Again!", "Who, me?", "Out of juice", "Same time?"],
  office: ["Roger that", "Running late", "Nailed it", "Circle back?", "BRB, nap", "Signing off"],
};
const poses = {
  fetch: ["Listening", "Chasing", "Tossing", "Looking away", "Napping", "Waving"],
  office: ["Alert", "Running late", "Celebrating", "Side-eye", "Napping", "Waving"],
};
const initial = {
  petId: "",
  marks: [] as Mark[],
  kind: "portrait" as Kind,
  style: "club",
  sourceId: "",
  pack: "fetch" as "fetch" | "office",
  lines: packs.fetch,
  title: "",
  label: "",
  traits: "",
  roleId: "",
  labId: "",
  labRevision: 0,
  story: "",
  referenceId: "",
};
type Form = typeof initial;
const empty = {
  skills: [
    { kind: "portrait", points: 4, version: 1, name: "Signature portrait" },
    { kind: "stickers", points: 6, version: 1, name: "Six tiny replies" },
  ],
  balance: { available: 0 },
  model: null,
  free: true,
  jobs: [],
  issues: [],
  projects: [],
};
const asset = (id: string) => "/api/asset/?id=" + encodeURIComponent(id);
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const time = (s: string) => new Date(s).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
const studio = (id: string) => "/create/?project=" + id;
const jobUrl = (id: string) => "/create/?job=" + id;
const topup = (to: string) => "/wallet/?returnTo=" + encodeURIComponent(to);
const box = (art: string, pet: string) => "/checkout/?asset=" + art + "&pet=" + pet;
const inflight = (j: Data) => j.status !== "done" && j.status !== "failed";
const format = (k: string) => (k === "portrait" ? "Portrait set" : "Six stickers");
const sample = (dog: string, style: string) =>
  "/gallery-art/" + dog + "-" + (dog === "captain" ? style + "-" : "") + "photo.webp";
const skin = (style: string) => {
  const [, , ink, paper, accent] = styles.find((s) => s[0] === style) || styles[0];
  return { "--cr-ink": ink, "--cr-paper": paper, "--cr-pop": accent } as CSSProperties;
};
function nextForm(person: Data, pet: string, kind: Kind): Form {
  const dog = person?.pets?.find((p: Data) => p.id === pet);
  const photo = person?.assets?.find((a: Data) => a.pet_id === pet && a.kind === "photo");
  return {
    ...initial,
    kind,
    petId: pet,
    sourceId: photo?.id || "",
    traits: dog?.details?.traits || "",
    story: dog?.details?.story || "",
    label: dog ? dog.name + " · " + format(kind) : "",
  };
}
function Artboard({
  f,
  photo,
  name,
  look,
  example,
}: {
  f: Form;
  photo: string;
  name: string;
  look: string;
  example: boolean;
}) {
  const [view, setView] = useState("card");
  const { kind, style } = f;
  const [showSource, compare] = useState(false);
  const board = kind === "stickers" ? "stickers" : view;
  const options =
    kind === "portrait"
      ? [
          ["card", "Star card"],
          ["circle", "Avatar"],
          ["phone", "Lock screen"],
        ]
      : [];
  const presented = example && look ? "/gallery-art/" + look + "-" + style + ".webp" : photo;
  return (
    <section className="cr-stage" style={skin(style)}>
      <div className="cr-stage-label">
        <span>{example ? "Gallery sample" : "Layout preview"}</span>
        <button onClick={() => compare(!showSource)} aria-pressed={showSource}>
          <Images size={16} />
          {showSource ? "Show design" : "Original"}
        </button>
      </div>
      <div className="cr-work">
        {showSource ? (
          <img className="cr-original" src={photo} alt="Selected reference" />
        ) : board === "stickers" ? (
          <div className="cr-sheet">
            {f.lines.map((line, i) => (
              <div key={i}>
                <div>
                  <img src={presented} alt="" />
                  <b>{["!", ">>", "×2", "?", "Zz", "♡"][i]}</b>
                </div>
                <span>{line}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className={"cr-piece cr-" + board + " cr-" + style}>
            {board === "phone" && <span className="cr-clock">9:41</span>}
            {board !== "circle" && <span className="cr-strip">P I X E L P U P &nbsp; / &nbsp; M V P</span>}
            <div className="cr-halo">
              <img src={presented} alt={name} />
              <i>✦</i>
              <em>✴</em>
            </div>
            {board !== "circle" && (
              <div className="cr-plate">
                <strong style={{ fontSize: Math.min(9, 130 / Math.max(name.length, 1)) + "cqw" }}>
                  {name}
                </strong>
                {f.title && <small>{f.title}</small>}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="cr-caption">
        {!!options.length && (
          <div className="cr-tabs">
            {options.map(([id, label]) => (
              <button
                key={id}
                aria-pressed={view === id && !showSource}
                onClick={() => {
                  setView(id);
                  compare(false);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <p>
          {example
            ? "Example only. Choose your own pup to make a set."
            : kind === "stickers"
              ? "Layout study · Six captions, plus six text-free stickers."
              : "Check the crop. Final spacing and type may vary."}
        </p>
      </div>
    </section>
  );
}

function Captions({ form, onChange }: { form: Form; onChange: (f: Partial<Form>) => void }) {
  return (
    <div className="cr-lines">
      {form.lines.map((v, i) => (
        <label key={i}>
          <span>
            {i + 1} · {poses[form.pack][i]}{" "}
            <button
              type="button"
              aria-label={"Reset line " + (i + 1)}
              onClick={() =>
                onChange({ lines: form.lines.map((x, n) => (n === i ? packs[form.pack][n] : x)) })
              }
            >
              <RotateCcw size={13} />
            </button>
          </span>
          <input
            value={v}
            maxLength={16}
            aria-invalid={!v.trim()}
            onChange={(e) => onChange({ lines: form.lines.map((x, n) => (n === i ? e.target.value : x)) })}
          />
        </label>
      ))}
    </div>
  );
}

function MyWork({ data, open }: { data: Data; open: (j: Data) => void }) {
  const [filters, filter] = useState<Data>({});
  const select = (k: string, name: string, opts: string[][]) => (
    <select
      aria-label={name}
      value={filters[k] || ""}
      onChange={(e) => filter({ ...filters, [k]: e.target.value })}
    >
      <option value="">{name}</option>
      {opts.map(([id, title]) => (
        <option key={id} value={id}>
          {title}
        </option>
      ))}
    </select>
  );
  const jobs: Data[] = data.jobs;
  const matches = jobs.filter((j) =>
    Object.keys(filters).every(
      (k) =>
        !filters[k] ||
        (k === "use"
          ? filters[k] === "print"
            ? j.art_id && !j.expired
            : j.files && !j.expired
          : k === "status"
            ? filters[k] === "active"
              ? inflight(j)
              : j.status === filters[k]
            : filters[k] === j[k]),
    ),
  );
  return (
    <section className="cr-library">
      <div className="cr-filter">
        {select(
          "pet_id",
          "All pups",
          Array.from(new Map(jobs.map((j) => [j.pet_id, j.brief.name])).entries()),
        )}
        {select(
          "project_id",
          "All projects",
          data.projects.map((p: Data) => [p.id, p.data.label]),
        )}
        {select("kind", "All formats", [
          ["portrait", "Portraits"],
          ["stickers", "Stickers"],
        ])}
        {select("status", "All stages", [
          ["active", "In progress"],
          ["done", "Ready"],
          ["failed", "Stopped"],
        ])}
        {select("use", "All rights", [
          ["print", "Box eligible"],
          ["digital", "Downloadable"],
        ])}
      </div>
      {!matches.length && (
        <div className="pp-card">
          {jobs.length
            ? "No matching sets. Try another filter."
            : "Your first collection starts with a photo. Make one in the studio."}
        </div>
      )}
      <div className="cr-grid">
        {matches.map((j) => (
          <button key={j.id} className="cr-item" onClick={() => open(j)} style={skin(j.brief.style)}>
            <div>
              {j.status === "done" && !j.expired ? (
                <img src={asset(j.files?.["star-card"] || j.preview_id)} alt={j.brief.name} />
              ) : (
                <span>{j.expired ? "Expired" : inflight(j) ? "In progress" : "Stopped"}</span>
              )}
            </div>
            <strong>
              {j.brief.name} · {format(j.kind)}
            </strong>
            <small>
              {date(j.created_at)} · v{j.version} · #{j.id.slice(0, 6)}
            </small>
            <small>
              {j.files
                ? "Download"
                : j.unlocked_at
                  ? "Expired"
                  : j.status === "done" && !j.expired
                    ? "Trial preview"
                    : j.status}
              {j.art_id && !j.expired ? " + box" : ""} {j.parent_id ? "· Revision" : ""}
            </small>
          </button>
        ))}
      </div>
    </section>
  );
}

function PhotoPicker({
  initialUser,
  onSignedIn,
  petId,
  onAdd,
  onCancel,
}: {
  initialUser?: Data;
  onSignedIn: () => Promise<Data>;
  petId: string;
  onAdd: (pet: string, id: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [login, showLogin] = useState(false);
  const [profile, chooseProfile] = useState("");
  const [profiles, listProfiles] = useState<Data[]>([]);
  const [src, setSrc] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [hint, setHint] = useState(""),
    [reading, setReading] = useState(false),
    [progress, setProgress] = useState(0),
    [busy, setBusy] = useState(false);
  const [zoom, scale] = useState(1),
    [x, moveX] = useState(50),
    [y, moveY] = useState(50),
    [consent, allow] = useState(false);
  const seq = useRef(0),
    canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<HTMLImageElement | null>(null),
    pup = useRef(petId);
  useEffect(() => {
    if (!src) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [src]);
  const reset = () => {
    scale(1);
    moveX(50);
    moveY(50);
  };
  async function read(file?: File) {
    if (!file || busy) return;
    const token = ++seq.current;
    setReading(true);
    try {
      await validatePhoto(file);
      if (token !== seq.current) return;
      const raw = await dataUrl(file),
        img = new Image();
      img.src = raw;
      await img.decode();
      if (token !== seq.current) return;
      const w = img.naturalWidth,
        h = img.naturalHeight;
      if (w * h > 36_000_000) throw Error("Try a photo under 36 megapixels.");
      const check = document.createElement("canvas");
      check.width = check.height = 24;
      const ctx = check.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 24, 24);
      const pixels = ctx.getImageData(0, 0, 24, 24).data;
      let light = 0;
      for (let i = 0; i < pixels.length; i += 4) light += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
      setHint(
        Math.min(w, h) < 480
          ? "A larger photo will keep the details sharper."
          : Math.max(w / h, h / w) > 3
            ? "Check that the crop includes both ears."
            : light / 576 < 44 || light / 576 > 232
              ? "Try a photo taken in softer daylight."
              : "",
      );
      image.current = img;
      setSrc(raw);
      setProgress(0);
      setError("");
      reset();
      allow(false);
    } catch (e) {
      if (token === seq.current) setError(e instanceof Error ? e.message : "Please try a different photo.");
    } finally {
      if (token === seq.current) setReading(false);
    }
  }
  useEffect(() => {
    const img = image.current,
      c = canvas.current;
    if (!img || !c) return;
    const w = img.naturalWidth,
      h = img.naturalHeight,
      size = Math.min(w, h) / zoom;
    c.width = c.height = Math.max(1, Math.round(size));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, ((w - size) * x) / 100, ((h - size) * y) / 100, size, size, 0, 0, c.width, c.height);
  }, [src, x, y, zoom]);
  async function send() {
    if (!canvas.current || busy || reading || !consent || !initialUser) return;
    const exportCrop = (quality: number) => new Promise<Blob | null>(resolve =>
      canvas.current!.toBlob(resolve, "image/jpeg", quality));
    setBusy(true);
    setProgress(0);
    setError("");
    try {
      let crop = await exportCrop(0.96);
      if (crop && crop.size > photoLimit) crop = await exportCrop(0.86);
      if (!crop || crop.size > photoLimit) throw Error("Choose a smaller crop to stay within 12 MiB.");
      const viewer = await api("me");
      if (viewer.user?.id !== initialUser.id) {
        allow(false);
        if (!viewer.user) showLogin(true);
        throw Error("Sign in to the same account to save this crop.");
      }
      if (!pup.current) pup.current = profile || (await api("pet.save", { name })).id;
      const out = await uploadPhoto({
        petId: pup.current,
        image: crop,
        consent: true,
        onProgress: (done, total) => setProgress(Math.round(100 * done / total)),
      });
      await onAdd(pup.current, out.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="pp-stack cr-upload"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void read(e.dataTransfer.files[0]);
      }}
    >
      <div className="pp-row">
        <h3>One pup in focus</h3>
        <button className="pp-link" onClick={() => { if (!src || confirm("Discard this unsaved crop?")) onCancel(); }} disabled={busy}>
          Close
        </button>
      </div>
      {!petId && profiles.length > 0 && (
        <label className="pp-field">Save to
          <select value={profile} disabled={busy || !!pup.current} onChange={e=>{ chooseProfile(e.target.value); allow(false); }}>
            <option value="">New pup</option>
            {profiles.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id.slice(0,4)}</option>)}
          </select>
        </label>
      )}
      {!petId && !profile && (
        <label className="pp-field">
          Pup’s name
          <input
            maxLength={16}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={busy || !!pup.current}
          />
        </label>
      )}
      <label className="pp-field">
        Drop a photo or browse
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }}
          disabled={busy}
        />
      </label>
      {src ? (
        <>
          <canvas ref={canvas} aria-label="Crop preview" />
          <div className="cr-sliders">
            {(
              [
                ["Zoom", zoom, scale, 1, 3, 0.05],
                ["Across", x, moveX, 0, 100, 1],
                ["Down", y, moveY, 0, 100, 1],
              ] as const
            ).map(([k, v, set, min, max, step]) => (
              <label key={k}>
                {k}
                <input
                  type="range"
                  disabled={busy}
                  value={v}
                  onChange={(e) => set(+e.target.value)}
                  min={min}
                  max={max}
                  step={step}
                />
              </label>
            ))}
            <button className="pp-link" onClick={reset} disabled={busy}>
              Reset crop
            </button>
          </div>
          {hint && <p>{hint}</p>}
          {login ? <SignIn onCancel={()=>showLogin(false)} onSigned={async user=>{
            try {
              if (initialUser && user.id !== initialUser.id) { setError("This crop belongs to your previous account. Sign in there to continue."); return; }
              const session = await onSignedIn();
              if (session.user?.id !== user.id) throw Error("Your account changed. Sign in again.");
              listProfiles(session.pets.filter((p:Data)=>!p.archived));
              showLogin(false); allow(false); setError("");
            } catch (e) {setError((e as Error).message);}
          }}/> : !initialUser ? <>
            <p className="pp-muted">Your photo stays on this device. Review it again after signing in.</p>
            <button className="pp-btn primary" disabled={reading} onClick={()=>showLogin(true)}>Sign in to save</button>
          </> : <>
          <p className="pp-muted">Private library · {initialUser.email}</p>
          <label>
            <input type="checkbox" disabled={busy || reading} checked={consent} onChange={(e) => allow(e.target.checked)} />I have
            permission to save this crop privately for designs and boxes. It stays in My pups until removed. Unfinished uploads expire after 24 hours.
          </label>
          <button
            className="pp-btn primary"
            onClick={send}
            disabled={busy || reading || !consent || (!name.trim() && !petId && !profile)}
          >
            {reading ? "Checking photo…" : busy ? (progress === 100 ? "Saving…" : `Uploading ${progress}%`) : error && consent ? "Retry saving" : "Save this photo"}
          </button>
          </>}
        </>
      ) : (
        <p>Choose a still JPG, PNG or WebP up to 12 MiB. Crop to one dog before uploading.</p>
      )}
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Collection({
  j,
  data,
  me,
  action,
  open,
  busy,
}: {
  j: Data;
  data: Data;
  me: Data;
  action: (op: string, d: Data) => void;
  open: (j: Data) => void;
  busy: boolean;
}) {
  const [problem, report] = useState(""),
    [changes, update] = useState<Form>({ ...initial, ...j.brief });
  const [see, compare] = useState("");
  const [editing, edit] = useState(false);
  const jobKey = useRef("");
  const parent = data.jobs.find((p: Data) => p.id === j.parent_id);
  const issue = data.issues.find((i: Data) => i.job_id === j.id);
  const src = me.assets.find((a: Data) => a.id === j.source_id);
  const price = data.skills.find((s: Data) => s.kind === j.kind);
  const late = inflight(j) && Date.parse(j.check_at) < Date.now();
  const ready = j.status === "done" && !j.expired;
  const show =
    see === "photo"
      ? src?.previewId
      : see === "previous"
        ? parent?.files?.["star-card"] || parent?.preview_id
        : j.files?.["star-card"] || j.preview_id;
  const options = [
    ["", "This set"],
    ...(src ? [["photo", "Original"]] : []),
    ...(parent && !parent.expired ? [["previous", "Previous"]] : []),
  ];
  const editForm = (d: Partial<Form>) => {
    jobKey.current = "";
    update({ ...changes, ...d });
  };
  return (
    <div className="cr-detail">
      <div className="cr-stage" style={skin(j.brief.style)}>
        <div className="cr-stage-label">
          <span>#{j.id.slice(0, 8)}</span>
          <span>{j.engine === "local" ? "Photo edition" : "AI edition"}</span>
        </div>
        <div className="cr-work">
          {ready ? (
            <img className="cr-original" src={asset(show)} alt={j.brief.name + " artwork"} />
          ) : (
            <div className="cr-status">
              {inflight(j) ? <LoaderCircle size={54} /> : <Star size={54} />}
              <h2>
                {j.expired
                  ? "Access ended"
                  : j.status === "failed"
                    ? "Set incomplete"
                    : j.status === "unknown" || late
                      ? "Checking in"
                      : j.status === "review"
                        ? "Final review"
                        : j.status === "queued"
                          ? "In the queue"
                          : j.status === "checking"
                            ? "Checking the set"
                            : "Making your set"}
              </h2>
            </div>
          )}
        </div>
        {ready && (
          <div className="cr-tabs">
            {options.map(([key, text]) => (
              <button key={key} aria-pressed={see === key} onClick={() => compare(key)}>
                {text}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pp-stack">
        <div className="pp-label">
          {j.name} · v{j.version} · {date(j.created_at)}
        </div>
        <h2>
          {j.brief.name}’s {j.kind === "portrait" ? "portrait set" : "tiny replies"}
        </h2>
        {inflight(j) && (
          <>
            <p aria-live="polite">
              {j.status === "unknown" || late
                ? "We’re checking the original request. Please don’t submit it again."
                : "Leave this tab any time. You can find this set in My work."}{" "}
              {j.points ? j.points + " credits held." : "No credits held."}
            </p>
            <p className="pp-muted">
              Follow-up by {time(late || j.status === "unknown" ? j.deadline : j.check_at)}. If the full set
              can’t be verified in 30 minutes, your held credits go back.
            </p>
            {j.engine !== "local" && !j.parent_id && (
              <details>
                <summary>Image processing permission</summary>
                <p>
                  Withdraw to stop further processing. Already sent requests cannot be recalled. Credits will
                  be released.
                </p>
                <button
                  disabled={busy}
                  className="pp-btn danger"
                  onClick={() => action("revoke", { id: j.id })}
                >
                  Withdraw permission
                </button>
              </details>
            )}
          </>
        )}
        {j.status === "failed" && (
          <>
            <p className="pp-error">{j.error} No credits spent.</p>
            {j.project_id && (
              <a className="pp-btn" href={studio(j.project_id)}>
                Review options
              </a>
            )}
          </>
        )}
        {ready && (
          <>
            <p className="pp-muted">
              {j.files ? "Downloads available" : "Marked trial · Box use and unlock available"} through{" "}
              {date(j.expires_at)}. {j.points} credits spent.
            </p>
            {j.files ? (
              <>
                <a href={asset(j.files.archive) + "&download=1"} className="pp-btn primary">
                  <Download size={18} />
                  Download all · ZIP
                </a>
                <details>
                  <summary>Individual PNGs · {Object.keys(j.files).length - 1}</summary>
                  <div className="cr-files">
                    {Object.keys(j.files)
                      .filter((k) => k !== "archive")
                      .sort()
                      .map((k) => (
                        <a key={k} href={asset(j.files[k]) + "&download=1"}>
                          <Download size={14} />
                          {k.replaceAll("-", " ")}
                        </a>
                      ))}
                  </div>
                </details>
                <button disabled={busy} className="pp-btn small" onClick={() => edit(!editing)}>
                  {editing ? "Keep current version" : "Edit text for free"}
                </button>
                {editing && (
                  <div className="pp-card pp-stack">
                    {j.kind === "portrait" ? (
                      <label className="pp-field">
                        New title
                        <input
                          value={changes.title}
                          onChange={(e) => editForm({ title: e.target.value })}
                          maxLength={26}
                        />
                      </label>
                    ) : (
                      <Captions form={changes} onChange={editForm} />
                    )}
                    <p className="pp-muted">A new version with the same artwork and download deadline.</p>
                    <button
                      disabled={busy}
                      className="pp-btn"
                      onClick={() =>
                        action("edit", {
                          key: (jobKey.current ||= crypto.randomUUID()),
                          id: j.id,
                          title: changes.title,
                          lines: changes.lines,
                        })
                      }
                    >
                      Save version · 0 credits
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p>Keep the exact artwork. Unlock your avatar, lock screen and star card for 365 days.</p>
                {price.paused ? (
                  <p>New unlocks are temporarily paused.</p>
                ) : price.points > data.balance.available ? (
                  <a className="pp-btn primary" href={topup(jobUrl(j.id))}>
                    Add credits for this set · {price.points} needed
                  </a>
                ) : (
                  <button
                    className="pp-btn primary"
                    disabled={busy}
                    onClick={() => action("unlock", { id: j.id, price: price.points, confirmed: true })}
                  >
                    Unlock this set · {price.points} credits
                  </button>
                )}
              </>
            )}
            {j.art_id ? (
              <a href={box(j.art_id, j.pet_id)} className="pp-btn">
                <Box size={17} />
                Try on a gift box
              </a>
            ) : (
              <p className="pp-muted">Digital stickers only · not for print</p>
            )}
            <details>
              <summary>Something wrong?</summary>
              {issue && <p className="pp-muted">{issue.reply || "Your report is with the team."}</p>}
              {issue?.status !== "open" && (
                <div className="pp-stack">
                  <textarea
                    value={problem}
                    maxLength={360}
                    placeholder="Which image? Tell us about a missing file, typo or markings."
                    onChange={(e) => report(e.target.value)}
                  />
                  <button
                    className="pp-btn small"
                    disabled={busy || !problem.trim()}
                    onClick={() => action("issue", { id: j.id, problem })}
                  >
                    Ask for a fix
                  </button>
                </div>
              )}
            </details>
          </>
        )}
        {j.art_id && <CreativeBoxes jobId={j.id} />}
        {src?.kind === "photo" && j.brief.marks?.length > 0 && (
          <CreativeMarks src={asset(src.previewId)} source={src.id} marks={j.brief.marks} />
        )}
        {parent && (
          <button className="pp-link" onClick={() => open(parent)}>
            Open the previous version
          </button>
        )}
        {j.project_id && ready && (
          <a className="pp-link" href={studio(j.project_id)}>
            Open the project
          </a>
        )}
      </div>
    </div>
  );
}

export default function CreativeStudio() {
  const [me, who] = useState<Data>({}),
    [data, store] = useState<Data>(empty);
  const [f, form] = useState<Form>(initial),
    [saved, record] = useState<Data | null>(null),
    [conflict, dispute] = useState<Data | null>(null);
  const [page, showPage] = useState("studio"),
    [look, sampleDog] = useState("otto"),
    [engine, useEngine] = useState("local"),
    [focus, select] = useState("");
  const [dirty, modified] = useState(false),
    [upload, pick] = useState(false),
    [busy, working] = useState(false),
    [error, notice] = useState(""),
    [mode, quote] = useState(""),
    [agreed, allow] = useState(false);
  const [checking, load] = useState(true),
    [autosave, sync] = useState(false);
  const intent = useRef(""),
    flag = useRef(false);
  const locationFor = (url: string) => history.replaceState(null, "", url);
  function reset() {
    modified(false);
    dispute(null);
    quote("");
    allow(false);
    pick(false);
    notice("");
    intent.current = "";
  }
  function resume(p: Data) {
    reset();
    record(p);
    form({
      ...initial,
      ...p.data,
      petId: p.pet_id,
      kind: p.kind,
      lines: p.data.lines?.length === 6 ? p.data.lines : packs.fetch,
    });
    showPage("studio");
    locationFor(studio(p.id));
  }
  const refresh = useCallback(async () => {
    const account = await api("me");
    const state = account.user
      ? await api("creative.list")
      : {
          ...empty,
          skills: (await api("public.skills")).map((s: Data) => ({
            ...s,
            points: s.price,
            name: empty.skills.find((x) => x.kind === s.kind)?.name,
          })),
        };
    who(account);
    store(state);
    return { account, state };
  }, []);
  useEffect(() => {
    let current = true;
    void refresh()
      .then(async ({ account, state }) => {
        if (!current) return;
        const q = new URLSearchParams(location.search);
        const kind =
          q.get("kind") === "stickers" ||
          account.assets.find((a: Data) => a.id === q.get("asset"))?.kind === "art"
            ? "stickers"
            : "portrait";
        const first = account.pets.filter((p: Data) => !p.archived);
        const target = account.assets.find((a: Data) => a.id === q.get("asset"));
        const id =
          first.find((p: Data) => p.id === (q.get("pet") || target?.pet_id))?.id || first[0]?.id || "";
        const base = nextForm(account, id, kind);
        const defaults = state.skills.find((s: Data) => s.kind === "stickers")?.captions;
        if (Array.isArray(defaults)) base.lines = defaults;
        const requested = account.assets.find(
          (a: Data) =>
            a.id === q.get("asset") && a.pet_id === id && (a.kind === "photo" || kind === "stickers"),
        );
        if (requested) base.sourceId = requested.id;
        if (styles.some(([key]) => key === q.get("style"))) base.style = q.get("style")!;
        if (q.get("ref") && account.user) {
          const lab = await api("project.get", {id:q.get("ref")});
          if (!current) return;
          if (!requested || requested.id!==lab.asset_id || id!==lab.pet_id)
            throw new Error("That project changed. Reopen it in Bandana Lab.");
          base.labId = lab.id;
          base.labRevision = lab.revision;
          if (q.get("role")) {
            const selected = lab.roles.find((r: Data) => r.id===lab.role_id && r.id===q.get("role") && r.reusable);
            if (!selected || requested.kind!=="photo") throw new Error("This character changed. Check the latest version in Bandana Lab.");
            base.roleId = selected.id;
            base.traits = selected.features;
            base.style = selected.style === "ink" ? "graphic" : "wash";
          }
        }
        if (["captain", "onyx", "peach", "dot", "otto"].includes(q.get("look") || ""))
          sampleDog(q.get("look")!);
        const existing = state.projects.find((p: Data) => p.id === q.get("project"));
        const job = state.jobs.find((j: Data) => j.id === q.get("job"));
        if (existing) resume(existing);
        else form(base);
        if (job) {
          select(job.id);
          showPage("detail");
        } else if (q.has("job") || q.has("library")) showPage("library");
      })
      .catch((e) => notice(e.message))
      .finally(() => {
        if (current) load(false);
      });
    return () => {
      current = false;
    };
  }, [refresh]);
  const active = data.jobs.some(inflight);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden && !flag.current)
        void refresh().catch(() => notice("We’ll check again when you’re back online."));
    }, 3500);
    return () => clearInterval(timer);
  }, [active, refresh]);
  useEffect(() => {
    if (!dirty) return;
    const leave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  async function run(fn: () => Promise<unknown>) {
    if (flag.current) return;
    flag.current = true;
    working(true);
    notice("");
    try {
      await fn();
    } catch (e) {
      notice((e as Error).message);
    } finally {
      flag.current = false;
      working(false);
    }
  }
  const update = (d: Partial<Form>) => {
    const changedPhoto = d.sourceId !== undefined && d.sourceId !== f.sourceId;
    const detached = f.roleId && (changedPhoto || d.roleId === "" || (d.style !== undefined && d.style !== f.style));
    form({ ...f, ...d, ...(changedPhoto ? { marks: [], labId: "", labRevision: 0 } : {}),
      ...(detached ? { roleId:"", traits:"" } : {}) });
    modified(true);
    notice("");
    intent.current = "";
    quote("");
    allow(false);
  };
  async function save(copy = false) {
    if (!copy && saved && !dirty) return saved;
    const p = await api("creative.save", {
      ...f,
      ...(saved && !copy ? { id: saved.id, rev: saved.rev } : {}),
      ...(copy ? {labId:"",labRevision:0} : {}),
    });
    if (p.conflict) {
      dispute(p.latest);
      return null;
    }
    record(p);
    if (f.labId) form(current=>({...current,labId:"",labRevision:0}));
    modified(false);
    dispute(null);
    store((old: Data) => ({ ...old, projects: [p, ...old.projects.filter((v: Data) => v.id !== p.id)] }));
    locationFor(studio(p.id));
    return p;
  }
  useEffect(() => {
    if (!autosave || !dirty || conflict || !f.petId || mode || page !== "studio" || busy || error) return;
    const timer = setTimeout(() => void run(() => save()), 2100);
    return () => clearTimeout(timer);
  });
  function open(j: Data, submitted = false) {
    if (!submitted && dirty && page === "studio" && !confirm("Open this set and leave unsaved changes?"))
      return;
    select(j.id);
    showPage("detail");
    modified(false);
    quote("");
    notice("");
    locationFor(jobUrl(j.id));
    window.scrollTo(0, 0);
  }
  function action(op: string, d: Data) {
    void run(async () => {
      const result = await api("creative." + op, d);
      await refresh();
      if (op !== "issue") open(result);
    });
  }
  function tab(name: string) {
    if (name === "studio" && page === "detail") {
      record(null);
      form(nextForm(me, pet?.id || pets[0]?.id || "", f.kind));
      reset();
    }
    if (
      page === "studio" &&
      dirty &&
      name === "library" &&
      !confirm("Open your library? Your work stays on this page until you leave.")
    )
      return;
    showPage(name);
    notice("");
    locationFor(
      name === "library" ? "/create/?library=1" : saved && page !== "detail" ? studio(saved.id) : "/create/",
    );
  }
  const pets: Data[] = me.pets?.filter((p: Data) => !p.archived) || [];
  const pet = pets.find((p) => p.id === f.petId);
  const assets: Data[] =
    me.assets?.filter((a: Data) => a.pet_id === f.petId && (a.kind === "photo" || f.kind === "stickers")) ||
    [];
  const photo = assets.find((a) => a.id === f.sourceId);
  const name = photo ? pet?.name : look[0].toUpperCase() + look.slice(1);
  const skill = data.skills.find((s: Data) => s.kind === f.kind);
  const isPortrait = f.kind === "portrait",
    canTry = isPortrait && data.free;
  const total = mode === "trial" ? 0 : skill.points;
  const balance = data.balance.available;
  const selected = data.jobs.find((j: Data) => j.id === focus);
  const hasFiles = !!photo && !!pet;
  const style = styles.find((s) => s[0] === f.style) || styles[0];
  function startPhoto() {
    pick(true);
    document.getElementById("pup-photo-start")?.scrollIntoView({block:"start"});
  }
  function switchPet(id: string) {
    if (dirty && !confirm("Change projects and leave unsaved edits?")) return;
    reset();
    record(null);
    form({ ...nextForm(me, id, f.kind), style: f.style });
    locationFor("/create/");
    if (!id) pick(true);
  }
  function formatChange(kind: Kind) {
    if (kind === f.kind) return;
    if (saved && dirty && !confirm("Start a new format without saving the latest changes?")) return;
    const initialLines = data.skills.find((s: Data) => s.kind === "stickers")?.captions;
    reset();
    record(null);
    form({
      ...f,
      kind,
      lines: initialLines && f.lines === packs.fetch ? initialLines : f.lines,
      label: pet ? pet.name + " · " + format(kind) : "",
      sourceId: kind === "portrait" && photo?.kind === "art" ? "" : f.sourceId,
    });
    modified(Boolean(pet));
    locationFor("/create/");
  }
  function confirmStart() {
    void run(async () => {
      const project = await save();
      if (!project) return;
      if (total > balance) {
        location.assign(topup(studio(project.id)));
        return;
      }
      const result = await api("creative.start", {
        ...f,
        mode,
        price: total,
        version: skill.version,
        engine,
        projectId: project.id,
        rev: project.rev,
        confirmed: true,
        authorized: agreed,
        key: (intent.current ||= crypto.randomUUID()),
      });
      await refresh();
      modified(false);
      quote("");
      intent.current = "";
      open(result, true);
    });
  }
  const versions = saved ? data.jobs.filter((j: Data) => j.project_id === saved.id) : [];
  return (
    <div className="cr-root pp-stack">
      <div className="cr-head">
        <div>
          <span className="pp-label">PixelPup / Design desk</span>
          <h1>
            Star studio<span>.</span>
          </h1>
        </div>
        <div className="pp-row">
          <div className="cr-tabs">
            <button aria-pressed={page === "studio"} onClick={() => tab("studio")} disabled={busy}>
              <Palette size={16} />
              Make a set
            </button>
            <button aria-pressed={page !== "studio"} disabled={busy} onClick={() => tab("library")}>
              <Images size={16} />
              My work · {data.jobs.length}
            </button>
          </div>
          {me.user && (
            <a className="pp-btn small" href={topup(saved ? studio(saved.id) : "/create/")}>
              <Sparkles size={16} />
              {balance} credits
            </a>
          )}
        </div>
      </div>
      {error && (
        <div role="alert" className="pp-error">
          {error}
        </div>
      )}
      {checking ? (
        <div role="status">Opening your studio…</div>
      ) : page === "library" ? (
        <MyWork data={data} open={open} />
      ) : page === "detail" && selected ? (
        <>
          <button className="pp-btn small" onClick={() => tab("library")}>
            <ArrowLeft size={16} />
            My work
          </button>
          <Collection key={selected.id} {...{ data, me, action, open, busy }} j={selected} />
        </>
      ) : (
        <>
          {conflict && (
            <div className="pp-card pp-stack" role="alert">
              <h3>A newer project was saved at {time(conflict.updated_at)}</h3>
              <p>
                Changed fields ·{" "}
                {Object.keys(f)
                  .filter(
                    (k) =>
                      JSON.stringify(conflict.data[k]) !== JSON.stringify(f[k as keyof Form]) &&
                      k !== "petId",
                  )
                  .join(", ") || "project timestamp"}
              </p>
              <div className="pp-row">
                <button className="pp-btn" onClick={() => resume(conflict)}>
                  Open newer draft
                </button>
                <button className="pp-btn primary" onClick={() => void run(() => save(true))}>
                  Save my copy
                </button>
              </div>
            </div>
          )}
          {f.roleId && <div className="pp-strip">
            Character notes · {f.traits}{" "}
            <button className="pp-link" onClick={()=>update({roleId:""})} disabled={busy}>Use just the photo</button>
          </div>}
          <fieldset disabled={busy} className="cr-layout">
            <aside className="cr-left pp-stack" id="pup-photo-start">
              <div className="pp-label">01 / Your star</div>
              {me.user ? (
                <>
                  {pets.length > 0 && (
                    <select
                      aria-label="Choose your pup"
                      value={f.petId}
                      onChange={(e) => switchPet(e.target.value)}
                    >
                      {pets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      <option value="">+ New pup</option>
                    </select>
                  )}
                  <div className="cr-photos">
                    {assets.map((a) => (
                      <button
                        aria-pressed={f.sourceId === a.id}
                        key={a.id}
                        title={a.label}
                        onClick={() => update({ sourceId: a.id, referenceId: "" })}
                      >
                        <img src={asset(a.previewId)} alt={a.label} />
                        {f.sourceId === a.id && <CheckCircle2 size={19} />}
                      </button>
                    ))}
                  </div>
                  {!upload && <button className="pp-btn small" onClick={startPhoto}>
                    <Upload size={14} />
                    Add photo
                  </button>}
                  {pet && (
                    <details className="cr-project">
                      <summary>Projects</summary>
                      <div className="pp-stack">
                        {!!data.projects.length && (
                          <select
                            aria-label="Open a project"
                            value={saved?.id || ""}
                            onChange={(e) => {
                              const p = data.projects.find((p: Data) => p.id === e.target.value);
                              if (!p) {
                                switchPet(f.petId);
                                return;
                              }
                              if (!dirty || confirm("Leave unsaved edits and open this project?")) resume(p);
                            }}
                          >
                            <option value="">New project</option>
                            {data.projects.map((p: Data) => (
                              <option key={p.id} value={p.id}>
                                {p.data.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <label>
                          Project name
                          <input
                            value={f.label}
                            maxLength={54}
                            onChange={(e) => update({ label: e.target.value })}
                          />
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            checked={autosave}
                            onChange={(e) => sync(e.target.checked)}
                          />
                          Autosave drafts
                        </label>
                        <button className="pp-btn small" onClick={() => void run(() => save())}>
                          <Cloud size={16} />
                          Save draft
                        </button>
                        <small>
                          {busy
                            ? "Working…"
                            : dirty || !saved
                              ? "Unsaved · this page only"
                              : "Saved " + time(saved.updated_at)}
                        </small>
                      </div>
                    </details>
                  )}
                  {!!versions.length && (
                    <div className="cr-versions">
                      <div className="pp-label">History</div>
                      {versions.map((j: Data) => (
                        <button key={j.id} className="pp-link" onClick={() => open(j)}>
                          #{j.id.slice(0, 6)} · {j.status}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {!upload && <>
                    <p className="pp-muted">Try a sample or crop a photo on this device. Sign in when you’re ready to save.</p>
                    <button className="pp-btn small" onClick={startPhoto}><Plus size={15} /> Use my pup</button>
                  </>}
                </>
              )}
                  {upload && (
                    <PhotoPicker
                      key={f.petId}
                      initialUser={me.user}
                      onSignedIn={async () => { const {account} = await refresh(); return account; }}
                      petId={f.petId}
                      onCancel={() => pick(false)}
                      onAdd={async (p, id) => {
                        const { account } = await refresh();
                        if (f.petId === p) update({ sourceId: id, referenceId: "" });
                        else {
                          record(null);
                          form({ ...nextForm(account, p, f.kind), sourceId: id, style: f.style });
                          modified(true);
                        }
                        pick(false);
                      }}
                    />
                  )}
              {!photo && !upload && (
                <>
                  <div className="pp-label">Sample pups</div>
                  <div className="cr-photos">
                    {["otto", "captain", "peach", "dot", "onyx"].map((p) => (
                      <button key={p} onClick={() => sampleDog(p)} aria-pressed={p === look} title={p}>
                        <img alt={p} src={sample(p, f.style)} />
                      </button>
                    ))}
                  </div>
                </>
              )}
              {hasFiles && (
                <a className="pp-link" href={box(photo!.id, f.petId)}>
                  Try on a gift box ↗
                </a>
              )}
            </aside>
            <Artboard
              {...{ f, look, name }}
              example={!hasFiles}
              photo={photo ? asset(photo.previewId) : sample(look, f.style)}
            />
            <section className="cr-controls pp-stack">
              <div className="pp-row">
                <div className="pp-label">02 / The collection</div>
                <a
                  className="pp-link"
                  style={{ fontSize: 13, marginLeft: "auto" }}
                  href={"/skills/" + f.kind + "/"}
                >
                  See examples ↗
                </a>
              </div>
              <div className="cr-choice">
                {(["portrait", "stickers"] as Kind[]).map((k) => (
                  <button key={k} aria-pressed={f.kind === k} onClick={() => formatChange(k)}>
                    {k === "portrait" ? <Star size={20} /> : <Sticker size={20} />}
                    <strong>{format(k)}</strong>
                    <small>{k === "portrait" ? "3 PNGs · Box ready" : "13 PNGs · Digital"}</small>
                  </button>
                ))}
              </div>
              <div className="cr-description">
                {isPortrait
                  ? "Avatar 1024², lock screen 1080 × 1920, star card 1080 × 1350."
                  : "Six transparent 512² stickers with and without text, plus a 1536 × 1024 sheet."}
              </div>
              {mode ? (
                <div className="pp-card pp-stack cr-review">
                  <div className="pp-row">
                    <button
                      className="pp-link"
                      onClick={() => {
                        quote("");
                        intent.current = "";
                      }}
                    >
                      ← Edit choices
                    </button>
                  </div>
                  <h3>
                    {name} · {style[1]}
                  </h3>
                  <p>
                    {skill.name} v{skill.version} ·{" "}
                    {mode === "trial" ? "Marked preview, 30 days" : "Full set, 365 days"}
                  </p>
                  {f.marks.length > 0 && (
                    <p>
                      {f.marks.length} marked features · {f.marks.map((p) => p.type).join(", ")}
                    </p>
                  )}
                  <p>
                    {photo?.label}
                    {f.referenceId && engine !== "local" ? " + second reference" : ""} ·{" "}
                    {engine === "local" ? "Local photo layout" : engine}
                  </p>
                  {engine !== "local" && (
                    <>
                      <p>
                        {f.traits || "No special markings"} · {f.story}
                      </p>
                      <label>
                        <input type="checkbox" checked={agreed} onChange={(e) => allow(e.target.checked)} />
                        Send the selected references, marked features, traits and story to OpenAI for this
                        set. A PixelPup reviewer may compare the result with my reference.
                      </label>
                    </>
                  )}
                  <strong>
                    {total} credits · {balance} available
                  </strong>
                  <p>
                    {balance >= total
                      ? balance -
                        total +
                        " left after reservation. Credits settle once the full set is ready."
                      : "You’ll return to this saved draft and confirm again."}
                  </p>
                  <button
                    disabled={
                      !hasFiles || skill.paused || (!agreed && engine !== "local" && balance >= total)
                    }
                    className="pp-btn primary"
                    onClick={confirmStart}
                  >
                    {balance < total
                      ? "Save & add credits"
                      : total
                        ? "Make my set · " + total + " credits"
                        : "Use my free trial"}
                    <ArrowRight size={16} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="pp-label">03 / Pick a look</div>
                  <div className="cr-styles">
                    {styles.map(([key, label]) => (
                      <button
                        key={key}
                        onClick={() => update({ style: key })}
                        aria-pressed={f.style === key}
                        style={skin(key)}
                      >
                        <span className={"cr-" + key}>
                          {hasFiles && engine === "local" ? (
                            <i>✦</i>
                          ) : (
                            <img src={"/gallery-art/" + look + "-" + key + ".webp"} alt="" />
                          )}
                          {key === f.style && <Check size={17} />}
                        </span>
                        {label}
                      </button>
                    ))}
                  </div>
                  {isPortrait ? (
                    <label className="pp-field">
                      Star title{" "}
                      <input
                        placeholder="e.g. Chief ball retriever"
                        value={f.title}
                        maxLength={26}
                        onChange={(e) => update({ title: e.target.value })}
                      />
                    </label>
                  ) : (
                    <>
                      <select
                        aria-label="Story pack"
                        value={f.pack}
                        onChange={(e) => {
                          const pack = e.target.value as Form["pack"];
                          update({ pack, lines: packs[pack] });
                        }}
                      >
                        <option value="fetch">Fetch fanatic</option>
                        <option value="office">Office buddy</option>
                      </select>
                      <Captions form={f} onChange={update} />
                    </>
                  )}
                  {hasFiles && photo?.kind === "photo" && (
                    <CreativeMarks
                      key={photo.id}
                      source={photo.id}
                      src={asset(photo.previewId)}
                      marks={f.marks}
                      update={(marks) => update({ marks })}
                    />
                  )}
                  {data.model && (
                    <label>
                      Process
                      <select
                        value={engine}
                        onChange={(e) => {
                          useEngine(e.target.value);
                          allow(false);
                        }}
                      >
                        <option value="local">Local photo layout</option>
                        <option value={data.model}>OpenAI · {data.model}</option>
                      </select>
                    </label>
                  )}
                  {engine !== "local" && (
                    <div className="pp-stack">
                      <select
                        value={f.referenceId}
                        aria-label="Extra reference"
                        onChange={(e) => update({ referenceId: e.target.value })}
                      >
                        <option value="">No extra photo</option>
                        {assets
                          .filter((a) => a.kind === "photo" && a.id !== f.sourceId)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.label}
                            </option>
                          ))}
                      </select>
                      <label>
                        Must-keep markings, as seen on screen
                        <input
                          maxLength={200}
                          placeholder="Patch over the left eye"
                          value={f.traits}
                          readOnly={!!f.roleId}
                          onChange={(e) => update({ traits: e.target.value })}
                        />
                      </label>
                      <label>
                        One little habit
                        <input
                          maxLength={120}
                          value={f.story}
                          onChange={(e) => update({ story: e.target.value })}
                        />
                      </label>
                    </div>
                  )}
                  <div className="cr-summary">
                    <strong>
                      {skill.name} · {skill.points} credits
                    </strong>
                    <p>
                      {engine === "local"
                        ? "Local demo · Seconds to render. Your photo stays a photo. Choose a palette and layout."
                        : "AI illustration · 2–10 min plus review."}{" "}
                      {canTry
                        ? "One free marked preview."
                        : isPortrait
                          ? "Trial already used or in progress."
                          : "Two caption sets included."}
                    </p>
                  </div>
                  <div className="cr-start">
                    {skill.paused ? (
                      <p>
                        New sets are paused.{" "}
                        <a className="pp-link" href="/skills/">
                          Browse other collections
                        </a>
                        .
                      </p>
                    ) : !me.user ? (
                      <button onClick={startPhoto} className="pp-btn primary">
                        Start with my photo <ArrowRight size={17} />
                      </button>
                    ) : !hasFiles ? (
                      <button
                        className="pp-btn primary"
                        onClick={() => {
                          pick(true);
                          document.querySelector(".cr-left")?.scrollIntoView({ block: "start" });
                        }}
                      >
                        Add your pup’s photo
                      </button>
                    ) : (
                      <>
                        {canTry && (
                          <button onClick={() => quote("trial")} className="pp-btn primary">
                            Review free trial <ArrowRight size={17} />
                          </button>
                        )}
                        <button
                          onClick={() => quote("paid")}
                          className={canTry ? "pp-link" : "pp-btn primary"}
                        >
                          Review full set · {skill.points} credits
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
              {error && <p className="pp-error">{error}</p>}
            </section>
          </fieldset>
        </>
      )}
    </div>
  );
}
