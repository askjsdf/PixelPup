"use client";

import { useEffect, useRef, useState } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api } from "@/components/system/client";
import {
  Appeal,
  brief,
  MoneyArt,
  Pair,
  errorText,
  returnPath,
  statusText,
  usd,
  when,
} from "@/components/system/MoneyBits";

type Move = {
  serial: string;
  source: string;
  reference: string;
  batch_id: string;
  ref: string;
  action: string;
  from_bucket: string;
  to_bucket: string;
  points: number;
  balance_after: number;
  created_at: string;
};
type Receipt = {
  id: string;
  kind: string;
  amount: number;
  status: string;
  created_at: string;
  expires_at: string;
};
type History = {
  costs: { portrait?: number; stickers?: number };
  available: number;
  reserved: number;
  frozen: number;
  gift: number;
  purchased: number;
  enabled: boolean;
  moves: Move[];
  payments: Receipt[];
};
const source: Record<string, string> = { box: "Box gift", credits: "Top-up", manual: "Adjustment" };
const action: Record<string, string> = {
  hold: "Held for creation",
  released: "Hold released",
  spent: "Delivered",
  reversed: "Credits returned",
  withdraw: "Credits withdrawn",
  freeze: "Frozen for review",
  unfreeze: "Review cleared",
  adjustment: "Correction",
  gift: "Box bonus",
  "top-up": "Pack added",
};
const signed = (n: number) => (n > 0 ? "+" + n : String(n));
const priceText = (credits: number, cost: number, noun: string) =>
  credits >= cost
    ? Math.floor(credits / cost) + " " + noun + (credits >= cost * 2 ? "s" : "")
    : cost - credits + " more for a " + noun;
const line = { borderTop: "1px dashed #aaa89c", paddingTop: 15, overflowWrap: "anywhere" as const };

function Entry({ move: m }: { move: Move }) {
  const delta = (bucket: string) =>
    m.to_bucket === bucket ? m.points : m.from_bucket === bucket ? -m.points : 0;
  const task = ["hold", "spent", "released", "reversed"].includes(m.action);
  return (
    <details style={line}>
      <summary style={{ cursor: "pointer" }}>
        <strong>
          {action[m.action] || m.action} · {m.points} cr
        </strong>
        <span className="pp-muted" style={{ display: "block" }}>
          {when(m.created_at)} · {source[m.source]}
        </span>
        Available {m.balance_after - delta("available")} → {m.balance_after} · Held{" "}
        {signed(delta("reserved"))}
      </summary>
      <div className="pp-stack" style={{ paddingBlock: 12 }}>
        <p>
          {m.points} from {m.from_bucket} to {m.to_bucket} · Posted
        </p>
        <div className="pp-row">
          {m.source !== "manual" && (
            <a className="pp-btn small" href={"/pay/?id=" + m.batch_id}>
              Payment {brief(m.batch_id)}
            </a>
          )}
          {m.source === "box" && (
            <a className="pp-btn small" href={"/orders/?id=" + m.ref}>
              Box {brief(m.ref)}
            </a>
          )}
          {task && (
            <a className="pp-btn small" href={"/create/?job=" + m.reference}>
              Creation {brief(m.reference)}
            </a>
          )}
        </div>
        <span className="pp-muted">Reference {m.reference}</span>
        <Appeal serial={m.serial} />
      </div>
    </details>
  );
}

export default function Wallet() {
  const [data, setData] = useState<History>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [back, setBack] = useState("/create/");
  const [filter, setFilter] = useState({ search: "", day: "", source: "", page: 0 });
  const purchase = useRef("");
  useEffect(() => {
    setBack(returnPath());
    let current = true;
    setBusy(true);
    setError("");
    api<History>("money.history", filter)
      .then((v) => {
        if (current) setData(v);
      })
      .catch((e) => {
        if (current) setError(errorText(e));
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
    };
  }, [filter]);
  async function buy() {
    if (busy) return;
    setBusy(true);
    setError("");
    purchase.current ||= crypto.randomUUID();
    try {
      const { id } = await api("money.buy", { key: purchase.current });
      window.location.assign("/pay/?id=" + id + "&returnTo=" + encodeURIComponent(back));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <SystemShell title="My credits" eyebrow="PixelPup Wallet">
      {error && (
        <div role="alert" className="pp-error">
          {error}{" "}
          <button className="pp-btn small" onClick={() => setFilter({ ...filter })}>
            Refresh
          </button>
        </div>
      )}
      {!data && !error && <p role="status">Fetching your credits…</p>}
      {data && (
        <div className="pp-stack">
          <div className="pp-grid">
            <section className="pp-card pp-stack" style={{ background: "#d3f1ee" }}>
              <div className="pp-row" style={{ justifyContent: "space-between" }}>
                <div>
                  <p className="pp-label">Available to create</p>
                  <strong style={{ font: "clamp(58px, 7vw, 92px)/1.15 var(--font-poster)" }}>
                    {data.available}
                  </strong>{" "}
                  credits
                </div>
                <MoneyArt name="ball" />
              </div>
              <Pair name="Top-ups & adjustments">{data.purchased}</Pair>
              <Pair name="Gift credits">{data.gift}</Pair>
              <Pair name="Held for creations">{data.reserved}</Pair>
              <Pair name="Frozen for review">{data.frozen}</Pair>
              <div>
                <a className="pp-btn" href={back}>
                  {back === "/create/" ? "Start creating" : "Back to my work"}
                </a>
              </div>
            </section>
            <section className="pp-card pp-stack">
              <div className="pp-row" style={{ justifyContent: "space-between" }}>
                <h2 className="pp-title">A little star power</h2>
                <span className="pp-chip">Practice pack · v1</span>
              </div>
              {(["portrait", "stickers"] as const).map((kind) => {
                const cost = data.costs[kind],
                  portrait = kind === "portrait";
                return (
                  <Pair
                    key={kind}
                    name={
                      <>
                        {portrait ? "Portrait set · 3 images" : "Sticker set · 13 images"}
                        {cost && (
                          <span className="pp-muted" style={{ display: "block" }}>
                            {data.available < cost ? "You need " : "You can make "}
                            {priceText(data.available, cost, portrait ? "portrait set" : "sticker set")}.
                          </span>
                        )}
                      </>
                    }
                  >
                    {cost ? cost + " credits" : "Paused"}
                  </Pair>
                );
              })}
              <p>
                Add one pack of 12 to bring your balance to <strong>{data.available + 12}</strong>. You’ll
                confirm your creation separately.
              </p>
              <div>
                <button disabled={busy || !data.enabled} className="pp-btn primary" onClick={buy}>
                  Add 12 credits · {usd(1200)}
                </button>
              </div>
              <p className="pp-muted">
                {data.enabled
                  ? "Simulated payment. No real charge."
                  : "Top-ups are paused. Your existing work and credits are safe."}
              </p>
            </section>
          </div>
          <details className="pp-card">
            <summary style={{ cursor: "pointer" }}>
              <strong>When do I spend credits?</strong>
            </summary>
            <p>
              We reserve credits when you confirm a creation. The oldest gifts go first, then the oldest
              top-ups. We spend them only when the complete set arrives. If a creation fails, we release its
              hold. A refund review may freeze credits from that purchase.
            </p>
            <p>
              Credits don’t expire. They’re for your own creations, without cash value. They can’t cover
              boxes, shipping or taxes.
            </p>
          </details>
          <div className="pp-row" style={{ justifyContent: "space-between" }}>
            <h2 className="pp-title">Activity</h2>
            <div className="pp-row">
              <button
                className="pp-btn small"
                disabled={busy || filter.page === 0}
                onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
              >
                Previous
              </button>
              <span>Page {filter.page + 1}</span>
              <button
                className="pp-btn small"
                disabled={busy || (data.moves.length < 21 && data.payments.length < 21)}
                onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
              >
                Next
              </button>
            </div>
          </div>
          <div className="pp-grid" style={{ alignItems: "start" }} aria-busy={busy}>
            <section className="pp-card pp-stack">
              <h3 className="pp-title">Credit history</h3>
              <form
                className="pp-stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  setFilter({
                    search: String(f.get("search")),
                    day: String(f.get("date")),
                    source: String(f.get("source")),
                    page: 0,
                  });
                }}
              >
                <label className="pp-field">
                  Look up a reference
                  <input type="search" name="search" placeholder="Creation, payment or order ID" />
                </label>
                <div className="pp-row">
                  <label className="pp-field">
                    Source
                    <select name="source">
                      <option value="">All sources</option>
                      <option value="box">Box gifts</option>
                      <option value="credits">Top-ups</option>
                      <option value="manual">Adjustments</option>
                    </select>
                  </label>
                  <label className="pp-field">
                    Date (UTC)
                    <input type="date" name="date" />
                  </label>
                </div>
                <div className="pp-row">
                  <button className="pp-btn small" disabled={busy}>
                    Filter
                  </button>
                  <button
                    type="reset"
                    className="pp-btn small"
                    onClick={() => setFilter({ search: "", day: "", source: "", page: 0 })}
                  >
                    Reset
                  </button>
                </div>
              </form>
              {!data.moves.length && <p className="pp-muted">No credit entries here yet.</p>}
              {data.moves.slice(0, 20).map((m) => (
                <Entry key={m.serial} move={m} />
              ))}
            </section>
            <section className="pp-card pp-stack">
              <h3 className="pp-title">Payment history</h3>
              <p className="pp-muted">
                All simulated checkouts. Open one to view a receipt or request a refund.
              </p>
              {!data.payments.length && <p>No checkouts on this page.</p>}
              {data.payments.slice(0, 20).map((p) => (
                <a key={p.id} href={"/pay/?id=" + p.id} style={line}>
                  <div className="pp-row" style={{ justifyContent: "space-between" }}>
                    <strong>
                      {p.kind === "credits" ? "Credit pack" : "Gift box"} {brief(p.id)}
                    </strong>
                    <b>{usd(p.amount)}</b>
                  </div>
                  <span className="pp-muted">
                    {when(p.created_at)} ·{" "}
                    {p.status === "open" && Date.parse(p.expires_at) < Date.now()
                      ? "Expired"
                      : statusText[p.status]}{" "}
                    →
                  </span>
                </a>
              ))}
            </section>
          </div>
        </div>
      )}
    </SystemShell>
  );
}
