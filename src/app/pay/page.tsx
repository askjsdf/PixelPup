"use client";

import { useEffect, useRef, useState } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api } from "@/components/system/client";
import {
  brief,
  MoneyArt,
  Pair,
  errorText,
  returnPath,
  statusText,
  usd,
  when,
} from "@/components/system/MoneyBits";

type Change = {
  id: string;
  status: string;
  state: string;
  amount: number;
  created_at: string;
  currency?: string;
};
type Payment = {
  id: string;
  kind: "box" | "credits";
  amount: number;
  points: number;
  ref: string;
  status: string;
  dispute: string;
  owner: boolean;
  enabled: boolean;
  expires_at: string;
  paid_at: string;
  checked_at: string;
  created_at: string;
  wallet: { available: number };
  attempts: Change[];
  refunds: Change[];
  refunded: number;
  inFlight: number;
  box?: {
    id: string;
    tier: string;
    version: number;
    city: string;
    state: string;
    terms: string;
    amounts: { price: number; shipping: number; tax: number };
  };
};
const formatClock = (n: number) => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
function orderHref(p: Payment) {
  return "/orders/?id=" + p.ref;
}

function Summary({ p }: { p: Payment }) {
  const { box } = p;
  return (
    <section className="pp-card pp-stack" style={{ background: "#ffedc6", alignSelf: "start" }}>
      <div className="pp-row" style={{ justifyContent: "space-between" }}>
        <div>
          <span className="pp-label">{box ? "Gift box · 1" : "Credit pack · v1"}</span>
          <h2 className="pp-title" style={{ textTransform: "capitalize" }}>
            {box ? box.tier : p.points + " credits"}
          </h2>
        </div>
        <MoneyArt name={box ? "box" : "designer"} />
      </div>
      {box ? (
        <>
          <Pair name="Signed proof">
            {brief(box.id)} · v{box.version}
          </Pair>
          <Pair name="Delivery to">
            {box.city}, {box.state}
          </Pair>
          <Pair name="Box">{usd(box.amounts.price)}</Pair>
          <Pair name="Shipping">{usd(box.amounts.shipping)}</Pair>
        </>
      ) : (
        <Pair name="One pack">{usd(p.amount)}</Pair>
      )}
      <Pair name="Tax">{usd(box?.amounts.tax || 0)}</Pair>
      <Pair name="Total · USD" strong>
        {usd(p.amount)}
      </Pair>
      {box && (
        <p>
          Includes {p.points} gift credits when payment is confirmed. We’ll review your box before any
          production step.
        </p>
      )}
      {!box && (
        <p>
          Add credits to your account for portraits and stickers. You choose when to start a creation. Credits
          have no cash value and can’t pay for a box.
        </p>
      )}
      <details>
        <summary style={{ cursor: "pointer" }}>
          <strong>Terms & refunds</strong>
        </summary>
        <p>
          {box
            ? box.terms
            : "Credits don’t expire. Request a refund below after payment. We freeze remaining credits from this pack during review. We review used or partially refunded packs individually."}
        </p>
      </details>
      <div className="pp-muted" style={{ overflowWrap: "anywhere" }}>
        Payee · PixelPup simulation
        <br />
        Payment {p.id}
        <br />
        {box && (
          <>
            Order {p.ref}
            <br />
          </>
        )}
        {when(p.created_at)}
      </div>
    </section>
  );
}
export default function Pay() {
  const [p, setP] = useState<Payment>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [outcome, setOutcome] = useState("success"),
    [fault, setFault] = useState(""),
    [back, setBack] = useState("/create/"),
    [now, setNow] = useState(0);
  const [accepted, accept] = useState(false);
  const key = useRef(""),
    isRunning = useRef(false);
  useEffect(() => {
    let current = true;
    const id = new URLSearchParams(window.location.search).get("id");
    setBack(returnPath());
    setNow(Date.now());
    if (!id) {
      setError("Choose a payment from your wallet.");
      return;
    }
    api<Payment>("money.get", { id })
      .then((r) => {
        if (current) setP(r);
      })
      .catch((e) => {
        if (current) setError(errorText(e));
      });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    if (p?.status !== "open") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [p?.status]);
  const waiting =
    p?.status === "pending" || !!p?.refunds.some((r) => r.state === "pending" || r.state === "requested");
  useEffect(() => {
    if (!waiting || !p?.id) return;
    let current = true;
    const timer = setInterval(async () => {
      if (document.hidden || isRunning.current) return;
      try {
        const r = await api<Payment>("money.get", { id: p.id });
        if (current && !isRunning.current) setP(r);
      } catch {
        /* User can check manually if an automatic refresh failed. */
      }
    }, 10000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [p?.id, waiting]);
  async function send(op: string, data: Record<string, unknown> = {}) {
    if (isRunning.current || !p) return;
    isRunning.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api<Payment>(op, { id: p.id, ...data });
      if (op === "money.request") {
        setP(await api<Payment>("money.get", { id: p.id }));
        key.current = "";
      } else setP(result);
      setNow(Date.now());
      setOutcome("success");
      setFault("");
    } catch (e) {
      setError(errorText(e));
      try {
        setP(await api<Payment>("money.get", { id: p.id }));
      } catch {}
    } finally {
      isRunning.current = false;
      setBusy(false);
    }
  }
  if (!p)
    return (
      <SystemShell title="Checkout" eyebrow="Simulated payment · No real charge">
        {error ? (
          <div className="pp-error" role="alert">
            {error}{" "}
            <a className="pp-btn" href="/wallet/">
              Open my wallet
            </a>
          </div>
        ) : (
          <p role="status">Checking your payment…</p>
        )}
      </SystemShell>
    );
  const credits = p.kind === "credits",
    paid = !!p.paid_at,
    left = Math.max(0, Math.ceil((Date.parse(p.expires_at) - now) / 1000));
  const expired = p.status === "open" && !left,
    open = p.status === "open" && !expired;
  const remaining = p.amount - p.refunded - p.inFlight;
  const disputed = ["open", "lost"].includes(p.dispute);
  const latest = p.attempts[0]?.status;
  return (
    <SystemShell
      title={open ? "Checkout" : expired ? "Quote expired" : statusText[p.status]}
      eyebrow="Simulated payment · No real charge"
    >
      <div className="pp-grid" style={{ alignItems: "start" }}>
        <Summary p={p} />
        <div className="pp-stack">
          <section className="pp-card pp-stack" aria-busy={busy}>
            {open && (
              <>
                <div className="pp-row" style={{ justifyContent: "space-between" }}>
                  <h2 className="pp-title">Practice checkout</h2>
                  <span className="pp-chip">Valid for {formatClock(left)}</span>
                </div>
                {latest && (
                  <p role="status" className="pp-error">
                    {statusText[latest]} · No charge. You can retry while your quote is valid.
                  </p>
                )}
                <p>No card needed. Pick what happens when you confirm.</p>
                {!p.enabled ? (
                  <p role="status" className="pp-error">
                    New payments are paused. Your existing credits, orders and downloads are still available.
                  </p>
                ) : (
                  <form
                    className="pp-stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void send("money.pay", { outcome, fault });
                    }}
                  >
                    <label className="pp-field">
                      Simulation result
                      <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                        <option value="success">Success</option>
                        <option value="decline">Declined</option>
                        <option value="cancel">Cancelled</option>
                        <option value="pending">Pending confirmation</option>
                      </select>
                    </label>
                    {outcome === "pending" && (
                      <p className="pp-muted">
                        Only the test operator can finish this scenario. While pending you can check the
                        status, but can’t pay again.
                      </p>
                    )}
                    {p.owner && (
                      <details>
                        <summary style={{ cursor: "pointer" }}>Owner test scenarios</summary>
                        <label className="pp-field">
                          Fault
                          <select value={fault} onChange={(e) => setFault(e.target.value)}>
                            <option value="">None</option>
                            <option value="delay">Delayed callback</option>
                            <option value="drop">Missing callback</option>
                            <option value="wrongAmount">Amount mismatch</option>
                            <option value="wrongCurrency">Currency mismatch</option>
                            <option value="late">Capture after expiry</option>
                          </select>
                        </label>
                      </details>
                    )}
                    <label style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                      <input
                        type="checkbox"
                        required
                        checked={accepted}
                        onChange={(e) => accept(e.target.checked)}
                      />
                      I agree to the terms and understand this is a simulation.
                    </label>
                    <div>
                      <button type="submit" className="pp-btn primary" disabled={!accepted || busy}>
                        {busy ? "Checking…" : "Simulate payment · " + usd(p.amount)}
                      </button>
                    </div>
                  </form>
                )}
                {credits && (
                  <div>
                    <button className="pp-btn small" disabled={busy} onClick={() => send("money.cancel")}>
                      Cancel this checkout
                    </button>
                  </div>
                )}
              </>
            )}
            {expired && (
              <p>
                This quote has ended.{" "}
                {credits
                  ? "Choose a new pack in your wallet."
                  : "Return to your order to review the next step."}
              </p>
            )}
            {p.status === "closed" && (
              <p>
                {p.refunds.some((r) => r.state === "succeeded")
                  ? "The unmatched payment was returned."
                  : "No payment was made. Your work is still yours."}
              </p>
            )}
            {p.status === "pending" && (
              <div role="status">
                <h2 className="pp-title">Checking with the simulator</h2>
                <p>Please don’t pay again. You can leave and reopen this payment in your wallet.</p>
                <p className="pp-muted">Last checked · {when(p.checked_at || p.attempts[0]?.created_at)}</p>
              </div>
            )}
            {p.status === "review" && (
              <p>
                This payment needs a closer look. We’ll hold the order and any credits while we check the
                receipt. Please don’t pay again.
              </p>
            )}
            {paid && (
              <div aria-live="polite" className="pp-stack">
                <h2 className="pp-title">
                  {p.status === "paid"
                    ? credits
                      ? "Credits added"
                      : "Box sent for review"
                    : "Payment summary"}
                </h2>
                <p>Payment confirmed · {when(p.paid_at)}</p>
                <Pair name="Available now">{p.wallet.available} credits</Pair>
                {!!(p.refunded || p.inFlight) && (
                  <>
                    <Pair name="Refunded">{usd(p.refunded)}</Pair>
                    <Pair name="Refund in review">{usd(p.inFlight)}</Pair>
                    <Pair name="Remaining amount">{usd(remaining)}</Pair>
                  </>
                )}
                {disputed && (
                  <p role="status" className="pp-error">
                    Payment disputed. Contact support before requesting a refund.
                  </p>
                )}
              </div>
            )}
            {waiting && (
              <div>
                <button className="pp-btn small" disabled={busy} onClick={() => send("money.sync")}>
                  Check status
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="pp-error">
                {error}
              </p>
            )}
            <div className="pp-row">
              {credits ? (
                <a className="pp-btn" href={back}>
                  Back to my work
                </a>
              ) : (
                <a className="pp-btn" href={orderHref(p)}>
                  View order & support
                </a>
              )}
              <a className="pp-btn small" href="/wallet/">
                My wallet
              </a>
            </div>
          </section>
          {Boolean(p.attempts.length || p.refunds.length) && (
            <section className="pp-card pp-stack">
              <h2 className="pp-title">Payment activity</h2>
              <p className="pp-muted">Simulated transactions · UTC</p>
              {p.refunds.map((r) => (
                <Pair
                  key={r.id}
                  name={
                    <>
                      Refund {brief(r.id)} · {usd(r.amount, r.currency)}
                      <br />
                      <small>{when(r.created_at)}</small>
                    </>
                  }
                >
                  {statusText[r.state]}
                </Pair>
              ))}
              {p.attempts.map((a) => (
                <Pair
                  key={a.id}
                  name={
                    <>
                      Attempt {brief(a.id)}
                      <br />
                      <small>{when(a.created_at)}</small>
                    </>
                  }
                >
                  {statusText[a.status]}
                </Pair>
              ))}
              {credits && paid && !p.inFlight && remaining > 0 && !disputed && (
                <details>
                  <summary style={{ cursor: "pointer" }}>
                    <strong>Request a refund</strong>
                  </summary>
                  <form
                    className="pp-stack"
                    style={{ marginTop: 12 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      key.current ||= crypto.randomUUID();
                      void send("money.request", {
                        amount: Math.round(Number(f.get("amount")) * 100),
                        key: key.current,
                        reason: f.get("reason"),
                      });
                    }}
                  >
                    <p>
                      Unused credits from this pack will be frozen during review. Other packs stay available.
                    </p>
                    <label className="pp-field">
                      Amount in USD · up to {usd(remaining)}
                      <input
                        required
                        type="number"
                        min="0.01"
                        max={remaining / 100}
                        step="0.01"
                        name="amount"
                        defaultValue={(remaining / 100).toFixed(2)}
                      />
                    </label>
                    <label className="pp-field">
                      What happened?
                      <textarea name="reason" maxLength={800} required />
                    </label>
                    <div>
                      <button className="pp-btn small" disabled={busy}>
                        Send refund request
                      </button>
                    </div>
                  </form>
                </details>
              )}
            </section>
          )}
        </div>
      </div>
    </SystemShell>
  );
}
