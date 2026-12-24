"use client";
import { useState, useEffect, useRef } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { AccessHelp } from "@/components/system/AccessHelp";
import SignIn from "@/components/system/SignIn";
import { api, dataUrl } from "@/components/system/client";

import { signInReturn } from "@/lib/signInReturn";
import { validatePhoto } from "@/lib/validatePhoto";
import { uploadPhoto } from "@/components/system/uploadPhoto";
type Row = Record<string, any>;
export default function Account() {
  const fileSeq = useRef(0);
  const [photoHint, setPhotoHint] = useState(""), [progress, setProgress] = useState(0);
  const [view, setView] = useState<Row | null>(null),
    [next, setNext] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [selected, select] = useState(""),
    [editing, edit] = useState<Row | null>(null),
    [image, setImage] = useState("");
  const [balance, credits] = useState<number | null>(null),
    [drafts, setDrafts] = useState<Row[]>([]);
  async function refresh() {
    const v = await api("me");
    setView(v);
    if (v.user) {
      select(
        (old) =>
          v.pets.find((x: Row) => x.id === old && !x.archived)?.id ||
          v.pets.find((x: Row) => !x.archived)?.id ||
          "",
      );
      const [wallet, items] = await Promise.all([api("money.history"), api("commerce.drafts")]);
      credits(wallet.available);
      setDrafts(items);
    }
  }
  async function run(action: () => Promise<any>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const back = signInReturn(location.search);
    if (back === "/admin/") { location.replace("/admin/"); return; }
    setNext(back);
    refresh().catch((e) => setError(e.message));
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  useEffect(() => {
    if (view?.user && location.hash === "#support") document.getElementById("support")?.scrollIntoView();
  }, [view?.user?.id]);
  async function remove(id: string) {
    await run(async () => {
      const a = await api("asset.impact", { id });
      const summary = [
        "Remove this photo from your private library?",
        "Affected work: " + a.projects.length + " creative projects and " + a.boxes.length + " box drafts.",
        a.unclaimed + " purchased collections have no recorded download. " + a.balance.available + " available credits will stay in your wallet.",
        "Unpurchased previews from this photo will expire now. Any associated character permissions will end.",
        a.designs.length + " related jobs. " + a.grants.length + " gallery permissions will be withdrawn.",
        a.orders.length +
          " signed orders keep separate production copies. Purchased downloads stay available.",
        "Access ends now. The active original is queued for deletion within 24 hours unless an active job requires review. Offline backups are separate.",
      ];
      if (confirm(summary.join("\n\n"))) await api("asset.delete", { id, confirm: true });
    });
  }
  const fail = error && (
    <div
      className="pp-error"
      role="alert"
      style={{ position: "sticky", top: 12, zIndex: 5 }}
      onClick={() => setError("")}
    >
      {error} &nbsp; ×
    </div>
  );
  if (!view) return <SystemShell>{fail || "Opening your library…"}</SystemShell>;
  if (!view.user)
    return (
      <SystemShell>
        {fail}
        <section className="pp-banner">
          <div>
            <img src="/captain/gift-run.webp" alt="Captain running with a present" />
            <div className="pp-label">My pups / 01</div>
            <h1>
              Who’s the star<span style={{ color: "var(--red)" }}>?</span>
            </h1>
            <p style={{ fontSize: 18, margin: "14px 0" }}>
              One photo of your dog can become a portrait, a set of stickers or a box of gifts.
            </p>
            <a className="pp-link" href="/studio/">
              Try Captain’s photos first ↗
            </a>
          </div>
          <SignIn
            onCancel={next ? () => location.assign(next) : undefined}
            onSigned={() => {
              if (next) location.replace(next);
              else void run(async () => {});
            }}
          />
        </section>
        <AccessHelp />
      </SystemShell>
    );
  const pet = view.pets.find((p: Row) => p.id === selected);
  const items = view.assets.filter((a: Row) => a.pet_id === selected);
  const choose = (key: string) => {
    fileSeq.current++; setPhotoHint(""); setProgress(0);
    select(key);
    edit(null);
    setImage("");
    setError("");
  };
  const unread = view.notifications.filter((n: Row) => !n.seen).length;
  return (
    <SystemShell>
      {fail}
      <div className="pp-row" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="pp-label">
            {view.user.email} · {view.user.role}
          </span>
          <h1>
            My pups<span style={{ color: "var(--red)" }}>.</span>
          </h1>
        </div>
        <div className="pp-row">
          <a className="pp-btn" href="/lab/">My projects ↗</a>
          <a className="pp-btn" href="/wallet/">
            {balance ?? "…"} credits
          </a>
          <button
            className="pp-link"
            onClick={() =>
              void run(async () => {
                if ((image || editing) && !confirm("Discard unsaved changes?")) return;
                await api("auth.logout");
                location.replace("/account/");
              })
            }
          >
            Sign out
          </button>
        </div>
      </div>
      {next && (
        <a className="pp-strip" href={next}>
          Continue to {next.split("/")[1]} →
        </a>
      )}
      {(view.unpaid?.length > 0 || view.attention?.length > 0) && (
        <section className="pp-stack">
          <h3>Needs a look</h3>
          {view.unpaid.map((p: Row) => (
            <a className="pp-strip" key={p.id} href={"/pay/?id=" + p.id}>
              {p.kind === "box" ? "Gift box" : "Credit pack"} ·{" "}
              {p.status === "open" ? "Resume checkout" : "Check payment status"} →
            </a>
          ))}
          {view.attention.map((a: Row) => (
            <a className="pp-strip" key={a.id} href={"/create/?job=" + a.id}>
              {a.kind} ·{" "}
              {a.status === "done" ? "Download by " + new Date(a.expires_at).toLocaleDateString() : a.status}{" "}
              →
            </a>
          ))}
        </section>
      )}
      {!!view.notifications.length && (
        <details className="pp-card" open={!!unread}>
          <summary>Inbox · {unread} new</summary>
          <div className="pp-stack">
            {view.notifications.map((n: Row) => (
              <div className="pp-row" key={n.id}>
                <span className="pp-label">{new Date(n.created_at).toLocaleDateString()}</span>
                {n.message}
                {n.link?.match(/^\/[a-z]+\//) && (
                  <a href={n.link} className="pp-link">
                    View →
                  </a>
                )}
              </div>
            ))}
            {unread > 0 && (
              <button className="pp-btn small" onClick={() => run(() => api("read.all"))}>
                Mark all read
              </button>
            )}
          </div>
        </details>
      )}
      <div className="pp-grid">
        <div className="pp-card pp-stack">
          <div className="pp-row">
            {view.pets
              .filter((p: Row) => !p.archived)
              .map((p: Row) => (
                <button
                  type="button"
                  key={p.id}
                  className={"pp-btn small " + (p.id === selected ? "primary" : "")}
                  onClick={() => choose(p.id)}
                >
                  {p.name} · {p.id.slice(0, 4)}
                </button>
              ))}
            {pet && (
              <button className="pp-link" onClick={() => edit({})}>
                + Add a pup
              </button>
            )}
          </div>
          {editing || !pet ? (
            <form
              key={editing?.id || "new"}
              className="pp-stack"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = Object.fromEntries(new FormData(e.currentTarget));
                void run(async () => {
                  if (
                    editing?.id &&
                    editing.name !== fields.name &&
                    !confirm(
                      "Rename this pup? Review " +
                        drafts.filter((x) => x.pet_id === pet.id).length +
                        " box drafts and " +
                        view.work.filter((x: Row) => x.pet_id === pet.id).length +
                        " creative projects before signing. Existing artwork and orders keep their original names.",
                    )
                  )
                    return;
                  const saved = await api("pet.save", { ...editing, name: fields.name, details: fields });
                  choose(saved.id);
                });
              }}
            >
              <h2>{editing?.id ? "Edit profile" : "Meet your leading pup"}</h2>
              <label className="pp-field">
                Your dog’s name
                <input required maxLength={16} name="name" placeholder="Milo" defaultValue={editing?.name} />
              </label>
              <details open={!!editing?.id}>
                <summary>More about your pup · optional</summary>
                {["breed", "traits", "story", "date"].map((k, i) => (
                  <label key={k} className="pp-field">
                    {["Breed", "Distinctive features", "Favorite memory or nickname", "Special date"][i]}
                    <input
                      name={k}
                      type={i === 3 ? "date" : "text"}
                      maxLength={[60, 200, 120, 10][i]}
                      defaultValue={editing?.details?.[k]}
                    />
                  </label>
                ))}
              </details>
              <div className="pp-row">
                <button disabled={busy} className="pp-btn primary">
                  Save profile →
                </button>
                {pet && (
                  <button type="button" onClick={() => edit(null)}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <>
              <h2>{pet.name}’s profile</h2>
              <p>{Object.values(pet.details).filter(Boolean).join(" · ")}</p>
              <div className="pp-row">
                <button className="pp-link" onClick={() => edit(pet)}>
                  Edit profile
                </button>
                <button
                  onClick={() => {
                    if (confirm("Hide this pup from new projects? You can restore this profile later."))
                      void run(() => api("pet.archive", { id: pet.id, archived: true }));
                  }}
                >
                  Archive
                </button>
              </div>
              <hr />
              <form
                key={selected}
                className="pp-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const el = e.currentTarget;
                  void run(async () => {
                    setProgress(0);
                    await uploadPhoto({petId: selected, image, consent:true, onProgress:(received,size) => setProgress(Math.round(100*received/size))});
                    setPhotoHint(""); setProgress(0);
                    el.reset();
                    setImage("");
                  });
                }}
              >
                <label className="pp-field">
                  Add a clear photo of {pet.name}
                  <input
                    type="file"
                    disabled={busy}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      const seq = ++fileSeq.current;
                      setError("");
                      try {
                        const checked = await validatePhoto(f);
                        const next = await dataUrl(f);
                        if (seq !== fileSeq.current) return;
                        setPhotoHint(checked.warning || ""); setImage(next); setProgress(0);
                      } catch (err) {
                        if (seq === fileSeq.current) setError((err as Error).message);
                      }
                    }}
                  />
                </label>
                {!image && (
                  <button
                    type="button"
                    className="pp-link"
                    onClick={async () => {
                      const seq=++fileSeq.current;
                      try {
                        const response = await fetch("/gallery-art/captain-club-photo.webp");
                        if (!response.ok) throw Error();
                        const sample = await dataUrl(await response.blob());
                        if(seq===fileSeq.current) setImage(sample);
                      } catch {
                        setError("Sample unavailable.");
                      }
                    }}
                  >
                    Try a sample photo of Captain
                  </button>
                )}
                {photoHint && <p role="status">{photoHint}</p>}
                {progress > 0 && busy && <progress value={progress} max={100} aria-label="Saving photo" />}
                {image && (
                  <img src={image} alt="Photo to be saved" style={{ maxHeight: 180, objectFit: "contain" }} />
                )}
                <label>
                  <input type="checkbox" key={image ? fileSeq.current : 0} required />I have permission to save this picture privately until I
                  remove it. AI processing and gallery display are separate choices.
                </label>
                <button className="pp-btn" disabled={!image || busy}>
                  Save photo
                </button>
              </form>
            </>
          )}
          {view.pets
            .filter((p: Row) => p.archived)
            .map((p: Row) => (
              <button
                key={p.id}
                className="pp-link"
                onClick={() => run(() => api("pet.archive", { id: p.id, archived: false }))}
              >
                Restore {p.name} · {p.id.slice(0, 4)}
              </button>
            ))}
        </div>
        <div className="pp-stack">
          <div className="pp-card pp-stack" style={{ background: "#dfeae6" }}>
            <img
              src="/captain/designer.webp"
              alt=""
              style={{ maxHeight: 180, objectFit: "contain", mixBlendMode: "multiply" }}
            />
            <h2>Give that face a fan club.</h2>
            <p>
              Try a sample portrait, make six stickers, or send a photo straight to the gift box. No artwork
              purchase needed.
            </p>
            <div className="pp-row">
              <a className="pp-btn primary" href={"/create/?pet=" + selected}>
                Create artwork ↗
              </a>
              <a className="pp-btn" href={"/checkout/?pet=" + selected}>
                Build a box ↗
              </a>
            </div>
          </div>
          {view.work
            ?.filter((x: Row) => x.pet_id === selected)
            .slice(0, 6)
            .map((x: Row) => (
              <a className="pp-strip" href={"/create/?project=" + x.id} key={x.id}>
                Resume {x.kind} · {new Date(x.updated_at).toLocaleString()} →
              </a>
            ))}
          {drafts
            .filter((x) => x.pet_id === selected)
            .map((x) => (
              <a className="pp-strip" href={"/checkout/?draft=" + x.id} key={x.id}>
                Continue {x.tier} · {new Date(x.updated_at).toLocaleString()} →
              </a>
            ))}
        </div>
      </div>
      {pet && (
        <section className="pp-stack">
          <h2>{pet.name}’s library</h2>
          {!items.length && (
            <p>
              No photos yet. Choose one with both ears in the frame, or{" "}
              <a className="pp-link" href="/studio/">
                try a sample
              </a>
              .
            </p>
          )}
          <div className="pp-library">
            {items.map((a: Row) => {
              const grant = view.consents.find(
                (c: Row) =>
                  c.purpose === "gallery" && c.ref === a.id && !c.revoked && new Date(c.expiry) > new Date(),
              );
              return (
                <div key={a.id} className="pp-stack">
                  <img src={"/api/asset/?id=" + a.previewId} alt={a.label} />
                  <strong>{a.label}</strong>
                  {a.expires_at && (
                    <span className="pp-muted">Until {new Date(a.expires_at).toLocaleDateString()}</span>
                  )}
                  <a href={"/checkout/?asset=" + a.id + "&pet=" + selected} className="pp-link">
                    Put on gifts →
                  </a>
                  {a.kind === "photo" ? (
                    <>
                      <a href={"/api/asset/?id=" + a.previewId + "&download=1"}>Download</a>
                      <button className="pp-btn small danger" onClick={() => void remove(a.id)}>
                        Remove photo
                      </button>
                    </>
                  ) : (
                    <>
                      <a href="/create/?library=1" className="pp-link">
                        Open my work
                      </a>
                      {grant ? (
                        <button onClick={() => run(() => api("account.revoke", { id: grant.id }))}>
                          End gallery permission · {new Date(grant.expiry).toLocaleDateString()}
                        </button>
                      ) : (
                        <button
                          className="pp-link"
                          onClick={() => {
                            if (
                              confirm(
                                "Allow a public preview of this artwork in the PixelPup Gallery for 30 days? No training or resale. You may withdraw at any time.",
                              )
                            )
                              void run(() => api("account.grant", { id: a.id, confirm: true }));
                          }}
                        >
                          Allow gallery use
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
      <div id="support" className="pp-grid">
        <form
          className="pp-card pp-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            void run(async () => {
              await api("support.open", Object.fromEntries(new FormData(f)));
              f.reset();
            });
          }}
        >
          <h2>Talk to the team</h2>
          <p>
            For a damaged item or a missing delivery,{" "}
            <a className="pp-link" href="/orders/">
              open your order
            </a>{" "}
            first.
          </p>
          <p className="pp-muted">An account closure request opens a review. It won’t delete your photos or clear any credits. We’ll check your orders and balance with you first.</p>
          <select aria-label="Topic" name="category">
            <option value="support">Account or project help</option>
            <option value="account-closure">Request account closure</option>
          </select>
          <input
            aria-label="Project number"
            name="ref"
            maxLength={90}
            placeholder="Project or order number (optional)"
          />
          <textarea
            name="body"
            required
            maxLength={900}
            placeholder="What happened?"
            aria-label="Describe your issue"
          />
          <button className="pp-btn" disabled={busy}>
            Send request →
          </button>
        </form>
        <div className="pp-stack">
          <h3>Requests</h3>
          {!view.tickets.length && <p>No open requests.</p>}
          {view.tickets.map((t: Row) => (
            <div className="pp-strip" key={t.id}>
              <b>
                {t.category} · {t.status}
              </b>
              <br />
              <small>{t.id}</small>
              <p>{t.body}</p>
              {view.threads?.[t.id]?.map((m: Row, i: number) => (
                <p key={i} style={{ marginBlock: 7 }}>
                  <b>{m.author === "staff" ? "PixelPup" : "You"} · </b>
                  {m.body}
                </p>
              ))}
              {!view.threads?.[t.id] && <strong>{t.reply}</strong>}
              {t.status !== "closed" && t.category !== "removal" && (
                <form
                  className="pp-stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    void run(async () => {
                      await api("support.reply", { id: t.id, body: new FormData(f).get("body") });
                      f.reset();
                    });
                  }}
                >
                  <textarea
                    name="body"
                    required
                    maxLength={900}
                    aria-label="Message"
                    placeholder="Add a reply"
                  />
                  <button disabled={busy} className="pp-btn small">
                    Reply
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      </div>
    </SystemShell>
  );
}
