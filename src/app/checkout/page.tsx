"use client";
import { useEffect, useRef, useState } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api, ApiError } from "@/components/system/client";
import { uploadPhoto } from "@/components/system/uploadPhoto";
import { validatePhoto } from "@/lib/validatePhoto";
import { Editor } from "@/components/system/CommerceEditor";
import {
  AddressFields,
  Bill,
  emptyAddress,
  ProofGrid,
  shareSummary,
} from "@/components/system/CommerceProofs";
import {
  boxChange,
  facesOf,
  versions,
  usd,
  type Design,
  type Preset,
  type Box,
  type Stock,
  type Preview,
} from "@/server/system/commerceLayout";
import css from "./commerce.module.css";

type Catalog = { skus: Stock[]; boxes: Box[] };
type Draft = { id: string; revision: number; updated_at: string };
type Proof = { config: Preset; rows: Preview[]; name: string };
const status = (x: string) => new Date(x).toLocaleString();
const fix = (cat: Catalog, tier: string): Preset => {
  const box = cat.boxes.find((b) => b.tier === tier) || cat.boxes[0];
  return { box, skus: box.items.map((k) => cat.skus.find((s) => s.key === k)!) };
};
const initial = (cfg: Preset, pet: string, main: string, color: string): Design => ({
  templates: versions(cfg),
  pet,
  main,
  tier: cfg.box.tier,
  note: "",
  color: cfg.box.colors.includes(color) ? color : "coral",
  faces: {},
  items: {},
});
const printable = (me: any, pet: string) =>
  me.assets.filter(
    (a: any) =>
      a.pet_id === pet &&
      ["photo", "art"].includes(a.kind) &&
      a.printable &&
      (!a.expires_at || Date.parse(a.expires_at) > Date.now()),
  );
const href = (params: Record<string, string>) => "/checkout/?" + new URLSearchParams(params).toString();
function draftTime(d: Draft) {
  return "v" + d.revision + " · " + status(d.updated_at);
}
export default function Checkout() {
  const [me, setMe] = useState<any>(null),
    [catalog, setCatalog] = useState<Catalog>(),
    [drafts, setDrafts] = useState<any[]>([]);
  const [selected, setSelected] = useState(""),
    [person, setPerson] = useState(""),
    [file, setFile] = useState<File>(),
    [photoHint, setPhotoHint] = useState(""),
    [checking, setChecking] = useState(false),
    [progress, setProgress] = useState<number>(),
    [consent, setConsent] = useState(false);
  const [design, setDesign] = useState<Design>(),
    [last, setLast] = useState<Design>(),
    [tier, setTier] = useState("core"),
    [face, setFace] = useState("");
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [warn, setWarn] = useState(""),
    [replace, setReplace] = useState(""),
    [old, setOld] = useState<Preview[]>();
  const [proof, setProof] = useState<Proof>(),
    [checks, setChecks] = useState<Record<string, string>>({}),
    [address, setAddress] = useState(emptyAddress);
  const [unapplied, setUnapplied] = useState(false);
  const [step, setStep] = useState(0),
    [quote, setQuote] = useState<any>(),
    [agreed, setAgreed] = useState(false),
    [clock, setClock] = useState(0);
  const [dirty, setDirty] = useState(false),
    [saving, setSaving] = useState(false),
    [saved, setSaved] = useState<Draft>(),
    [conflict, setConflict] = useState(false);
  const [changedAt, setChangedAt] = useState<Date>();
  const lab = useRef<{labId:string; labRevision:number; asset:string; pet:string} | null>(null);
  const selection = useRef(0);
  async function choosePhoto(next?: File) {
    if (!next || busy) return;
    const key = ++selection.current;
    setChecking(true);
    setError("");
    setConsent(false);
    setProgress(undefined);
    try {
      const meta = await validatePhoto(next);
      if (key !== selection.current) return;
      setFile(next);
      setPhotoHint(meta.warning || "");
    } catch (e) {
      if (key === selection.current) setError((e as Error).message);
    } finally {
      if (key === selection.current) setChecking(false);
    }
  }
  const anchor = useRef<Draft | undefined>(undefined),
    activeSave = useRef<Promise<Draft> | undefined>(undefined);
  const latest = useRef<Design | undefined>(undefined);
  const setCurrent = (d: Design) => {
    latest.current = d;
    setDesign(d);
    setTier(d.tier);
    setSelected(d.pet);
  };
  const mark = (d?: Draft) => {
    anchor.current = d;
    setSaved(d);
  };
  const guarded = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const create = (d: Design, unsaved = false) => {
    setCurrent(d);
    mark();
    setLast(undefined);
    setDirty(unsaved);
    setConflict(false);
    setChecks({});
    setProof(undefined);
    setQuote(undefined);
    setFace("");
    setStep(0);
    setAgreed(false);
  };
  useEffect(() => {
    let mounted = true;
    const start = async () => {
      const params = new URLSearchParams(location.search);
      const [cat, profile, list] = await Promise.all([
        api<Catalog>("catalog"),
        api("me"),
        api("commerce.drafts"),
      ]);
      if (!mounted) return;
      setCatalog(cat);
      setMe(profile);
      setDrafts(list);
      const revision = params.get("replace") || "",
        draft = params.get("draft"),
        copy = params.get("copy");
      const change = revision ? await api("commerce.order", { id: revision }) : null;
      if (!mounted) return;
      if (change) {
        if (!change.change)
          throw new Error("This change is no longer open. Check the order for its latest status.");
        setReplace(change.id);
        setOld(change.proofs);
        setAddress(change.change.address);
      }
      if (draft || copy) {
        const data = await api("commerce.open", { id: draft || copy });
        if (!mounted) return;
        const incoming = fix(cat, data.body.tier);
        const delta = boxChange(data.body, incoming, incoming);
        if (delta.add.length || delta.redo.length || delta.remove.length) {
          const message = [
            "Updated: " + delta.redo.join(", "),
            "Added: " + delta.add.join(", "),
            "Removed: " + delta.remove.join(", "),
          ]
            .filter((v) => !v.endsWith(": "))
            .join(". ");
          setWarn(message + ". Your original is saved. Review changes in this new copy before signing.");
          create(delta.next);
          return;
        }
        setCurrent(data.body);
        if (draft && !data.quote?.order_id) {
          mark(data);
          if (data.proofs) {
            setProof(data.proofs);
            if (data.quote && data.quote.amounts.replace === revision) {
              setAddress(data.quote.address);
              setQuote(data.quote);
              setClock(Date.now());
              setChecks(Object.fromEntries(data.proofs.rows.map((r: Preview) => [r.key, r.hash])));
              setStep(3);
            }
          }
        } else setWarn("Editing a copy. Signed orders stay unchanged.");
      } else if (change) create(change.change.design);
      else {
        const cfg = fix(cat, params.get("tier") || "core");
        const pets = profile.pets.filter((p: any) => !p.archived);
        const asset = params.get("asset"),
          petParam = params.get("pet") || profile.assets.find((a: any) => a.id === asset)?.pet_id;
        const pet = pets.find((p: any) => p.id === petParam)?.id || pets[0]?.id || "";
        const options = printable(profile, pet),
          photo = options.find((a: any) => a.id === asset) || options[0];
        setTier(cfg.box.tier);
        setSelected(pet);
        if (asset && photo?.id !== asset)
          setWarn("That picture is no longer available for print. Choose a new one.");
        if (photo && (!asset || photo.id === asset)) {
          const next = initial(cfg, pet, photo.id, params.get("color") || "coral");
          const ref = params.get("ref");
          if (ref) {
            const source = await api("project.get",{id:ref});
            if (!mounted) return;
            if (source.pet_id!==pet || source.asset_id!==photo.id)
              throw new Error("That project changed. Check the latest version in Bandana Lab.");
            lab.current={labId:source.id,labRevision:source.revision,pet,asset:photo.id};
            const front = facesOf(cfg.skus).find(f=>f.sku.key==="bandana" && f.side==="front");
            if (source.target==="bandana" && front)
              next.faces[front.key]={...source.placement,background:"#ffe0d3"};
          }
          create(next);
        }
      }
      if (params.get("face")) setFace(params.get("face")!);
    };
    start()
      .catch((e) => {
        if (mounted) setError(e.message);
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (!quote) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [quote]);
  useEffect(() => {
    if (!dirty) return;
    const block = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", block);
    return () => window.removeEventListener("beforeunload", block);
  }, [dirty]);
  async function persist(d: Design, copy = false): Promise<Draft> {
    if (activeSave.current) await activeSave.current;
    if (!copy && !dirty && anchor.current) return anchor.current;
    setSaving(true);
    const base = copy ? undefined : anchor.current;
    const link = !base && !copy && lab.current?.pet===d.pet && lab.current.asset===d.main ? lab.current:null;
    const pending = api<Draft>("commerce.save", { id: base?.id, revision: base?.revision, body: d,
      ...(link ? {labId:link.labId,labRevision:link.labRevision}:{}),
    });
    activeSave.current = pending;
    try {
      const result = await pending;
      lab.current=null;
      mark(result);
      if (latest.current === d) setDirty(false);
      setConflict(false);
      history.replaceState(null, "", href({ draft: result.id, ...(replace ? { replace } : {}) }));
      setDrafts((list) => [
        { ...result, pet_id: d.pet, tier: d.tier, body: d },
        ...list.filter((l) => l.id !== result.id),
      ]);
      return result;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        api("commerce.drafts")
          .then(setDrafts)
          .catch(() => {});
      }
      throw e;
    } finally {
      activeSave.current = undefined;
      setSaving(false);
    }
  }
  useEffect(() => {
    if (!design || !dirty || saving || busy || conflict || error) return;
    const timer = window.setTimeout(() => persist(design).catch((e) => setError(e.message)), 900);
    return () => window.clearTimeout(timer);
  });
  const move = (n: number) => {
    setError("");
    setStep(n);
    setAgreed(false);
    window.scrollTo({ top: 0 });
  };
  const edit = (d: Design) => {
    setLast(design);
    setCurrent(d);
    setChangedAt(new Date());
    setDirty(true);
    setError("");
    setQuote(undefined);
    setProof(undefined);
    setAgreed(false);
  };
  const cfg = catalog ? fix(catalog, tier) : null;
  const pets = me?.pets.filter((p: any) => !p.archived) || [];
  const name = pets.find((p: any) => p.id === selected)?.name;
  const photos = me ? printable(me, selected) : [];
  const count = proof?.rows.filter((r) => checks[r.key] === r.hash && !r.error).length ?? 0;
  const expiry = quote ? Math.max(0, Math.floor((Date.parse(quote.expires_at) - clock) / 1000)) : 0;
  const intro =
    step === 0
      ? "Build a box"
      : step === 1
        ? "Check each side"
        : step === 2
          ? "Where’s it going?"
          : "One last look";
  const toast = error && (
    <div role="alert" className={"pp-error " + css.error}>
      {error}{" "}
      {!me && (
        <button className="pp-link" onClick={() => location.reload()}>
          Try again
        </button>
      )}
    </div>
  );
  if (!catalog || !cfg || !me)
    return <SystemShell title="Build a box">{toast || <p>Opening your studio…</p>}</SystemShell>;
  const switchTier = (b: Box) => {
    if (!design) return;
    const { keep, add, redo, remove, next } = boxChange(design, cfg, fix(catalog, b.tier));
    const target = drafts.find((d) => d.pet_id === selected && d.tier === b.tier);
    if (
      target &&
      confirm(
        "You have a " +
          b.name +
          " draft from " +
          status(target.updated_at) +
          ". Open it? Choose Cancel to make a new copy instead.",
      )
    ) {
      void guarded(async () => {
        await persist(design);
        location.assign(href({ draft: target.id }));
      });
      return;
    }
    if (
      !confirm(
        "Keep: " +
          (keep.join(", ") || "none") +
          ". Add and review: " +
          (add.join(", ") || "none") +
          ". Rework: " +
          (redo.join(", ") || "none") +
          ". Leave in your previous draft: " +
          (remove.join(", ") || "none") +
          ". Save this box and make a " +
          b.name +
          " copy?",
      )
    )
      return;
    void guarded(async () => {
      await persist(design);
      create(next, true);
      await persist(next, true);
      if (b.tier === "memorial" && next.note)
        setWarn("Check the message on your card before signing this keepsake.");
    });
  };
  const review = () =>
    guarded(async () => {
      const d = await persist(design!);
      const result = await api<Proof>("commerce.proof", d);
      setProof(result);
      setChecks((prev) =>
        Object.fromEntries(
          result.rows.filter((r) => r.hash === prev[r.key] && !r.error).map((r) => [r.key, r.hash]),
        ),
      );
      move(1);
    });
  const calculate = () =>
    guarded(async () => {
      const q = await api("commerce.quote", {
        id: saved!.id,
        revision: saved!.revision,
        approvals: checks,
        address,
        replace,
      });
      mark({ ...saved!, revision: q.revision });
      setQuote(q);
      setClock(Date.now());
      move(3);
    });
  const reopen = (to: number) =>
    guarded(async () => {
      mark(await api("commerce.reopen", { id: saved?.id, revision: saved?.revision, quote: quote.id }));
      setQuote(undefined);
      move(to);
    });
  const sign = () =>
    guarded(async () => {
      const order = await api("commerce.sign", { quote: quote.id, agree: agreed });
      location.assign(replace ? "/orders/?id=" + order.id : "/pay/?id=" + order.payment);
    });
  return (
    <SystemShell>
      <div className={css.space}>
        <div>
          <div className="pp-label">Box Studio {replace ? "· Change request" : ""}</div>
          <h1>{intro}</h1>
        </div>
        <div className={css.stages}>
          {["Design", "Proof", "Delivery", "Confirm"].map((s, i) => (
            <span key={s} aria-current={step === i ? "step" : undefined}>
              {i + 1} {s}
            </span>
          ))}
        </div>
      </div>
      {toast}
      {warn && <div className="pp-strip">{warn}</div>}
      {busy && (
        <p role="status" className="pp-strip">
          Checking your box…
        </p>
      )}
      {conflict && (
        <section className="pp-card pp-stack">
          <h3>Keep both versions?</h3>
          <p>
            Your edit: {changedAt?.toLocaleString()}. Cloud copy:{" "}
            {status(drafts.find((d) => d.id === saved?.id)?.updated_at)}. Both affect this box.
          </p>
          <div className="pp-row">
            <a className="pp-link" href={href({ draft: saved!.id })}>
              Open latest draft
            </a>
            <button
              className="pp-btn"
              disabled={busy}
              onClick={() =>
                guarded(async () => {
                  await persist(design!, true);
                })
              }
            >
              Save my edits as a copy
            </button>
          </div>
        </section>
      )}
      {step === 0 && !replace && (
        <div className={css.space}>
          <div className="pp-row">
            {pets.length > 0 && (
              <select
                style={{ width: "auto" }}
                value={selected}
                aria-label="Pup"
                onChange={(e) => location.assign(href({ pet: e.target.value, tier }))}
              >
                {pets.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <a
              className="pp-link"
              href={"/account/?returnTo=" + encodeURIComponent(href({ pet: selected, tier }))}
            >
              My photos
            </a>
            <a className="pp-link" href={"/create/?pet=" + selected}>
              Create art
            </a>
          </div>
          {drafts.length > 0 && (
            <select
              style={{ width: "auto", maxWidth: "100%" }}
              value=""
              aria-label="Open a saved draft"
              onChange={(e) => location.assign(href({ draft: e.target.value }))}
            >
              <option value="" disabled>
                Open a saved draft ({drafts.length})
              </option>
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  {pets.find((p: any) => p.id === d.pet_id)?.name || "Archived"} · {d.tier} · {draftTime(d)}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {step === 0 && !design && (
        <section className="pp-card pp-banner">
          <div className="pp-stack">
            <h2>Start with one photo.</h2>
            <p>
              A photo of your pup is all you need. No AI or credits required. For the clearest print, choose a
              picture at least 1,200 pixels across.
            </p>
            {photos.length > 0 && (
              <div className="pp-row">
                {photos.map((p: any) => (
                  <button
                    className="pp-btn"
                    key={p.id}
                    onClick={() => create(initial(cfg, selected, p.id, "coral"))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
            {!selected && (
              <label className="pp-field">
                Your pup’s name
                <input value={person} maxLength={16} onChange={(e) => setPerson(e.target.value)} />
              </label>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Pup photo"
              disabled={busy}
              onChange={(e) => {
                void choosePhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {checking ? <p role="status">Checking your photo…</p> : file && (
              <p style={{ overflowWrap: "anywhere" }}>{file.name} {photoHint}</p>
            )}
            <label>
              <input type="checkbox" checked={consent} disabled={busy || checking || !file}
                onChange={(e) => setConsent(e.target.checked)} />I can use this photo and agree to private
              storage for my box. I can remove it from My pups. Unfinished uploads expire after 24 hours.
              Signed copies stay with their orders.
            </label>
            <button
              className="pp-btn primary"
              disabled={busy || checking || !consent || !file || !(selected || person.trim())}
              onClick={() =>
                guarded(async () => {
                  setProgress(0);
                  const petId = selected || (await api("pet.save", { name: person })).id;
                  setSelected(petId);
                  const result = await uploadPhoto({
                    petId, image: file!, consent,
                    onProgress: (done, total) => setProgress(Math.round(100 * done / total)),
                  });
                  location.assign(href({ pet: petId, asset: result.id, tier }));
                })
              }
            >
              {progress === undefined ? "Use my photo →" :
                busy ? progress === 100 ? "Saving photo…" : `Uploading ${progress}%` : "Retry upload →"}
            </button>
          </div>
          <div>
            <img src="/captain/box.webp" alt="Captain with a sample gift box" />
          </div>
        </section>
      )}
      {step === 0 && design && (
        <>
          <fieldset disabled={busy} style={{ minWidth: 0, border: "none", padding: 0, margin: 0 }}>
            <Editor
              key={tier}
              cfg={cfg}
              catalog={catalog}
              design={design}
              name={name || ""}
              photos={photos}
              face={face}
              onFace={setFace}
              onChange={edit}
              replace={!!replace}
              onTier={switchTier}
              onPending={setUnapplied}
              proofs={proof?.rows}
              approvals={checks}
              onUndo={
                last
                  ? () => {
                      edit(last);
                      setLast(undefined);
                    }
                  : undefined
              }
            />
          </fieldset>
          {unapplied && (
            <p className="pp-strip">Apply the new box portrait or keep the original before continuing.</p>
          )}
          {!cfg.box.enabled && (
            <p className="pp-error">This box is preview-only. Save your draft or select an available box.</p>
          )}
          <div className={css.space + " " + css.dock}>
            <div>
              <strong>
                {cfg.box.name} · {usd(cfg.box.price)} estimated
              </strong>
              <p className="pp-muted" role="status">
                {saving
                  ? "Saving…"
                  : dirty
                    ? "Unsaved changes"
                    : saved
                      ? "Saved " + draftTime(saved)
                      : "New draft"}
              </p>
            </div>
            <div className="pp-row">
              <button
                className="pp-link"
                disabled={busy || saving || conflict || unapplied}
                onClick={() =>
                  guarded(async () => {
                    await persist(design);
                  })
                }
              >
                Save draft
              </button>
              <button
                className="pp-btn primary"
                disabled={busy || saving || conflict || unapplied || !cfg.box.enabled || !name}
                onClick={review}
              >
                Review my box →
              </button>
            </div>
          </div>
        </>
      )}
      {proof && step === 1 && (
        <>
          <div className={css.space}>
            <p>
              Open each proof to check the crop, spelling and blank areas. The cut line and guide marks won’t
              print.
            </p>
            <button className="pp-link" onClick={() => move(0)}>
              Back to design
            </button>
          </div>
          <ProofGrid
            {...proof}
            old={old}
            approvals={checks}
            onCheck={(r, on) => setChecks((v) => ({ ...v, [r.key]: on ? r.hash : "" }))}
            onEdit={(key) => {
              setFace(key);
              move(0);
            }}
          />
          <div className={css.space + " " + css.dock}>
            <strong>
              {count} of {proof.rows.length} sides checked
            </strong>
            <div className="pp-row">
              <button
                className="pp-link"
                onClick={() => shareSummary(proof.rows).catch((e) => setError(e.message))}
              >
                Save share image
              </button>
              <button
                className="pp-btn primary"
                disabled={count !== proof.rows.length || busy}
                onClick={() => move(2)}
              >
                Continue to delivery
              </button>
            </div>
          </div>
          <p className="pp-muted">
            The share image includes printed names, without the card message, address or order details.
          </p>
        </>
      )}
      {step === 2 && (
        <form
          className="pp-card pp-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void calculate();
          }}
        >
          <h2>Shipping details</h2>
          <p>Order updates will go to {me.user.email}.</p>
          <fieldset style={{ border: 0, padding: 0, minWidth: 0 }} disabled={busy || !!replace}>
            <AddressFields
              value={address}
              onChange={(v) => {
                setAddress(v);
                setQuote(undefined);
              }}
            />
          </fieldset>
          <div className={css.space + " " + css.dock}>
            <button type="button" className="pp-link" onClick={() => move(1)}>
              Back to proofs
            </button>
            <button className="pp-btn primary" disabled={busy}>
              Get my total →
            </button>
          </div>
        </form>
      )}
      {step === 3 && quote && proof && (
        <>
          <div className="pp-grid">
            <div className="pp-card pp-stack">
              <h2>
                {proof.name} · {cfg.box.name}
              </h2>
              <p>
                1 box in {design!.color}. {proof.rows.length} print sides checked.
              </p>
              <p style={{ whiteSpace: "pre-wrap" }}>Card message · {design!.note || "Blank"}</p>
              <button className="pp-link" disabled={busy} onClick={() => reopen(1)}>
                Review artwork
              </button>
              <h3>Delivery</h3>
              <p>
                {address.recipient}
                <br />
                {address.street} {address.suite}
                <br />
                {address.city}, {address.state} {address.zip} · US
              </p>
              {!replace && (
                <button className="pp-link" disabled={busy} onClick={() => reopen(2)}>
                  Edit address
                </button>
              )}
            </div>
            <div className="pp-card pp-stack">
              <div className={css.space}>
                <h2>Practice total</h2>
                <span className="pp-chip">
                  {expiry ? Math.floor(expiry / 60) + "m " + (expiry % 60) + "s left" : "Expired"}
                </span>
              </div>
              <Bill amounts={quote.amounts} />
              {cfg.box.price !== quote.amounts.price && (
                <p className="pp-strip">
                  Current box price {usd(cfg.box.price)}. We’ll honor your quoted price until it expires.
                </p>
              )}
              <p className="pp-muted">
                Valid until {status(quote.expires_at)}. {quote.terms}
              </p>
              {expiry ? (
                <>
                  <label>
                    <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />I
                    approve all sides, the address, total and custom order terms. I authorize printing this version for this order only. This does not grant permission to publish it or train AI.
                  </label>
                  <button className="pp-btn primary" disabled={!agreed || busy} onClick={sign}>
                    {replace ? "Sign new proof · no new charge" : "Sign & continue to payment →"}
                  </button>
                </>
              ) : (
                <button className="pp-btn primary" disabled={busy} onClick={calculate}>
                  Refresh my price
                </button>
              )}
            </div>
          </div>
          <ProofGrid {...proof} old={old} />
        </>
      )}
    </SystemShell>
  );
}
