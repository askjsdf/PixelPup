"use client";
import { useEffect, useState } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api, dataUrl } from "@/components/system/client";
import { AddressFields, Bill, ProofGrid, emptyAddress } from "@/components/system/CommerceProofs";
import { labels, usd } from "@/server/system/commerceLayout";
import css from "../checkout/commerce.module.css";

const stamp = (v: string) => new Date(v).toLocaleString();
const tickets: Record<string, string> = {
  review: "Awaiting review",
  resign: "Your signature is needed",
  reprint: "Replacement in progress",
  refund: "Waiting for the refund result",
  closed: "Resolved",
  declined: "Request declined",
};
const kinds: Record<string, string> = {
  art: "Change artwork",
  address: "Change address",
  cancel: "Cancel my box",
  replace: "Replace an item",
  refund: "Request a refund",
};
function Service({ o, update }: { o: any; update: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const shipped = ["shipped", "delivered"].includes(o.stage);
  const [kind, setKind] = useState(shipped ? "replace" : "art"),
    [piece, setPiece] = useState(""),
    [reason, setReason] = useState(""),
    [image, setImage] = useState<File>(),
    [issue, setIssue] = useState("damage"),
    [address, setAddress] = useState(emptyAddress);
  const submit = async () => {
    setMessage("");
    setBusy(true);
    try {
      if (image && image.size > 6 * 1024 * 1024) throw new Error("Choose an image up to 6 MB.");
      const result = await api("commerce.service", {
        id: o.id,
        ticket: o.ticket?.id,
        kind: o.ticket ? "supplement" : kind,
        reason,
        ...(!o.ticket
          ? {
              piece: kind === "cancel" || issue === "missing-package" ? "" : piece,
              address,
              issue: shipped ? issue : "",
              image: image ? await dataUrl(image) : undefined,
            }
          : {}),
      });
      setReason("");
      setImage(undefined);
      setMessage("Request " + result.id.slice(0, 8) + " · " + tickets[result.status]);
      await update();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!o.paid_at || o.stage === "cancelled") return null;
  return (
    <section className="pp-card pp-stack">
      <h2>{o.ticket ? "Your request" : shipped ? "Something wrong?" : "Need to make a change?"}</h2>
      {o.ticket ? (
        <div className="pp-stack">
          <div className="pp-strip">
            <strong>{tickets[o.ticket.status]}</strong> · {o.ticket.id.slice(0, 8)}
            <br />
            {kinds[o.ticket.kind]} · {o.ticket.reason}
          </div>
          {o.ticket.plan && <p>{o.ticket.plan}</p>}
          {o.ticket.status === "resign" && (
            <a className="pp-btn primary" href={"/checkout/?replace=" + o.id}>
              Review and sign the new box →
            </a>
          )}
          {o.ticket.status === "review" && <p>PixelPup support · Next review by {stamp(o.ticket.replyAt)}</p>}
          {o.ticket.notes.map((text: string, i: number) => (
            <p key={i}>{text}</p>
          ))}
        </div>
      ) : (
        <p>
          {shipped
            ? "Tell us what happened and what would help. We’ll review your request against the signed proof and packing record."
            : "We’ll pause the next step while we check. Changes depend on whether the workshops or carrier can still stop the order."}
        </p>
      )}
      <details>
        <summary>
          {o.ticket ? "Add a message" : shipped ? "Report an issue" : "Request a change or cancellation"}
        </summary>
        <form
          className="pp-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {!o.ticket && (
            <>
              {shipped && (
                <label className="pp-field">
                  What happened?
                  <select
                    value={issue}
                    onChange={(e) => {
                      setIssue(e.target.value);
                      if (e.target.value === "missing-package") setKind("refund");
                    }}
                  >
                    {Object.entries({
                      damage: "Damaged",
                      missing: "Missing item",
                      wrong: "Wrong item",
                      print: "Printing issue",
                      "missing-package": "Package never arrived",
                      other: "Other",
                    }).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="pp-field">
                Preferred outcome
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {(shipped
                    ? issue === "missing-package"
                      ? ["refund"]
                      : ["replace", "refund"]
                    : ["art", "address", "cancel"]
                  ).map((v) => (
                    <option key={v} value={v}>
                      {kinds[v]}
                    </option>
                  ))}
                </select>
              </label>
              {((shipped && issue !== "missing-package") || kind === "art") && (
                <label className="pp-field">
                  Affected gift
                  <select required={shipped} value={piece} onChange={(e) => setPiece(e.target.value)}>
                    <option value="">{shipped ? "Choose one item" : "Whole box"}</option>
                    {o.all.map((item: any) => (
                      <option key={item.piece} value={item.piece}>
                        {item.name}
                        {kind === "refund" ? " · " + usd(o.amounts.shares[item.piece]) : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "address" && <AddressFields value={address} onChange={setAddress} />}
              {shipped && (
                <label className="pp-field">
                  Private photo (optional)
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setImage(e.target.files?.[0])}
                  />
                </label>
              )}
            </>
          )}
          <label className="pp-field">
            Your message
            <textarea
              required
              maxLength={600}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
            />
          </label>
          <button className="pp-btn" disabled={busy || !reason.trim()}>
            {busy ? "Sending…" : "Send request"}
          </button>
        </form>
      </details>
      {message && (
        <p role="status" className="pp-strip">
          {message}
        </p>
      )}
      <a className="pp-link" href="/account/#support">
        Contact support or request another review
      </a>
    </section>
  );
}
function Detail({
  order: o,
  refresh,
  cancel,
}: {
  order: any;
  refresh: () => Promise<void>;
  cancel: () => void;
}) {
  const signature = o.signatures[0];
  const pending = o.stage === "awaiting",
    open = pending && o.money.status === "open";
  const expired = Date.parse(signature.expires_at) < Date.now();
  const canPay = open && o.supply && !expired;
  return (
    <>
      <div className={css.space}>
        <a className="pp-link" href="/orders/">
          ← All orders
        </a>
        <button onClick={refresh} className="pp-btn small">
          Refresh status
        </button>
      </div>
      <div className="pp-grid">
        <section className="pp-stack">
          <div className="pp-card pp-stack">
            <span className="pp-label">Box order · {o.id}</span>
            <div className={css.space}>
              <h2>
                {o.pup} · {o.box}
              </h2>
              <span className="pp-chip">{labels[o.stage]}</span>
            </div>
            <p>
              {o.color} · {o.all.length} pieces · {o.address}{" "}
              {o.addressVersion > 1 && " · address v" + o.addressVersion}
            </p>
            {o.hold && <p className="pp-strip">On hold while our team checks this order.</p>}
            {open && !canPay && (
              <p className="pp-error">
                {expired ? "Your quote expired." : "This box is currently unavailable."} Close this checkout
                before requesting a new quote.
              </p>
            )}
            {pending && o.money.status !== "open" && (
              <p className="pp-strip">Payment is {o.money.status}. Check the result before trying again.</p>
            )}
            <div className="pp-row">
              <a className={"pp-btn " + (canPay ? "primary" : "")} href={"/pay/?id=" + o.payment}>
                {canPay ? "Continue to payment →" : "Check payment"}
              </a>
              {open && (
                <button className="pp-link" onClick={cancel}>
                  Cancel checkout
                </button>
              )}
              {!pending && (
                <a className="pp-link" href={"/checkout/?copy=" + signature.draft}>
                  Make a new copy
                </a>
              )}
            </div>
            {pending && !expired && (
              <p className="pp-muted">Quote valid until {stamp(signature.expires_at)}</p>
            )}
            <Bill amounts={o.amounts} />
            <p>
              Payment · {o.money.status} {o.money.refunded > 0 && " · Returned " + usd(o.money.refunded)}
            </p>
            {o.refunds.map((r: any) => (
              <p key={r.id} className="pp-muted">
                Refund {r.id.slice(0, 8)} · {usd(r.amount)} · {r.state} · {stamp(r.created_at)}
              </p>
            ))}
          </div>
          <Service key={o.stage + o.run} o={o} update={refresh} />
        </section>
        <section className="pp-stack">
          {o.tracking.map((t: any) => (
            <div key={t.tracking} className="pp-card pp-stack">
              <h3>
                {t.replacement ? "Replacement" : "Gift box"} ·{" "}
                {t.delivered ? "Delivered" : t.pickedUp ? "On the way" : "Awaiting pickup"}
              </h3>
              <p>
                {t.carrier} · {t.tracking}
              </p>
              {t.pickedUp && <p>Picked up {stamp(t.pickedUp)}</p>}
              {t.delivered && <p>Delivered {stamp(t.delivered)}</p>}
            </div>
          ))}
          <div className="pp-card pp-stack">
            <h2>Box updates</h2>
            <ol className={css.timeline}>
              {o.events.map((e: any, i: number) => (
                <li key={i}>
                  <p>{e.label}</p>
                  <small className="pp-muted">{stamp(e.at)}</small>
                </li>
              ))}
            </ol>
          </div>
          {o.cases.length > 0 && (
            <details className="pp-card">
              <summary>Request history ({o.cases.length})</summary>
              <div className="pp-stack">
                {o.cases.map((c: any) => (
                  <div key={c.id}>
                    <span className="pp-label">
                      {c.id.slice(0, 8)} · {stamp(c.opened)}
                    </span>
                    <p>
                      <strong>{tickets[c.status]}</strong> · {kinds[c.kind]} {c.piece}
                    </p>
                    <p>
                      {c.reason} {c.hasEvidence ? "· Private photo attached" : ""}
                    </p>
                    {c.plan && <p>{c.plan}</p>}
                    {c.notes.map((n: string, i: number) => (
                      <p key={i}>{n}</p>
                    ))}
                  </div>
                ))}
              </div>
            </details>
          )}
        </section>
      </div>
      <details className="pp-card">
        <summary>
          Signed proof · v{o.revision} · {stamp(signature.created_at)}
        </summary>
        <div className="pp-stack">
          <p className="pp-muted">
            Active proof {signature.id} · {o.terms}
          </p>
          <ProofGrid config={o.config} rows={o.proofs} />
          {o.signatures.slice(1).map((s: any) => (
            <p key={s.id}>
              Retired proof · v{s.version} · {s.id} · {stamp(s.created_at)}
            </p>
          ))}
        </div>
      </details>
    </>
  );
}
export default function Orders() {
  const [order, setOrder] = useState<any>(),
    [rows, setRows] = useState<any[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  const [filter, setFilter] = useState("all"),
    [query, setQuery] = useState("");
  const load = async () => {
    setError("");
    setBusy(true);
    try {
      const key = new URLSearchParams(location.search).get("id");
      if (key) setOrder(await api("commerce.order", { id: key }));
      else setRows((await api("commerce.list")).list);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const cancel = async () => {
    if (!confirm("Close this practice checkout? Your design will still be available as a copy.")) return;
    try {
      await api("commerce.service", { id: order.id, kind: "cancel" });
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const filtered = rows.filter((o) => {
    const done = ["cancelled", "delivered"].includes(o.stage);
    return (
      (o.id + " " + o.pup + " " + o.box).toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "all" ||
        (filter === "action" && (o.hold || o.service || o.money === "review")) ||
        (filter === "waiting" && o.stage === "awaiting") ||
        (filter === "open" && !done && o.stage !== "awaiting") ||
        (filter === "done" && done))
    );
  });
  return (
    <SystemShell eyebrow="Private · practice orders" title={order ? "Your box" : "My orders"}>
      {error && (
        <div className="pp-error" role="alert">
          {error}{" "}
          <a className="pp-link" href="/orders/">
            View my orders
          </a>
        </div>
      )}
      {busy && <p role="status">Checking your orders…</p>}
      {order ? (
        <Detail order={order} refresh={load} cancel={cancel} />
      ) : (
        !busy &&
        !error &&
        (rows.length ? (
          <>
            <div className="pp-grid">
              <input
                placeholder="Search by order number, pup or box"
                aria-label="Find an order"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <select aria-label="Order status" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All orders</option>
                <option value="waiting">Awaiting payment</option>
                <option value="action">Needs attention</option>
                <option value="open">In progress</option>
                <option value="done">Completed or closed</option>
              </select>
            </div>
            {!filtered.length && <p>No matches. Try a different status or order number.</p>}
            <div className="pp-grid">
              {filtered.map((o) => (
                <a key={o.id} href={"/orders/?id=" + o.id} className="pp-card pp-stack">
                  <div className={css.space}>
                    <span className="pp-label">{stamp(o.created_at)}</span>
                    <span className="pp-chip">{o.hold ? "On hold" : labels[o.stage]}</span>
                  </div>
                  <h2>
                    {o.pup} · {o.box}
                  </h2>
                  <p className="pp-muted">{o.id}</p>
                  <div className={css.space}>
                    <strong>
                      {usd(o.total)} · {o.money}
                    </strong>
                    <span className="pp-link">
                      {o.service === "resign" ? "Review changes" : "View order"} →
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </>
        ) : (
          <div className="pp-card pp-banner">
            <div className="pp-stack">
              <h2>Your first box starts with one photo.</h2>
              <p>Saved designs live in Box Studio. Sign a proof to see an order here.</p>
              <a href="/checkout/" className="pp-btn primary">
                Open Box Studio →
              </a>
            </div>
            <div>
              <img src="/captain/box.webp" alt="Captain with a sample box" />
            </div>
          </div>
        ))
      )}
    </SystemShell>
  );
}
