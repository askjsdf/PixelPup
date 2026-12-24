"use client";
import { useState, useEffect, useRef } from "react";
import { api } from "./client";

type Envelope = { challenge: string; inbox?: string; state: string; masked: string };
const notes: Record<string, string> = {
  delivered: "Your code was delivered. It’s good for 10 minutes.",
  accepted: "Your code is on its way. Check your spam folder too.",
  delayed: "Delivery is taking longer than usual. Only your newest code will work.",
  failed: "We couldn’t deliver that email. Check the address or request a new code.",
  expired: "That code is no longer active. Request a new one to continue.",
  unknown: "We couldn’t confirm delivery. If a code arrives, you can still try it.",
};

export default function SignIn({ onSigned, onCancel }: {
  onSigned: (user: any) => void;
  onCancel?: () => void;
}) {
  const [email, setEmail] = useState(""), [envelope, setEnvelope] = useState<Envelope | null>(null);
  const [code, setCode] = useState(""), [error, setError] = useState(""), [busy, lock] = useState(false);
  const [clock, setClock] = useState(Date.now), [issued, setIssued] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const wait = Math.max(0, Math.ceil((issued + 60_000 - clock) / 1000));
  const expired = !!envelope && (clock >= issued + 600_000 || envelope.state === "expired");
  const inactive = expired || envelope?.state === "failed";
  const refresh = async (item: Envelope) => {
    const result = await api("auth.delivery", { challenge: item.challenge });
    setEnvelope(prev => prev?.challenge === item.challenge ? { ...prev, state: result.state } : prev);
  };
  useEffect(() => {
    if (!envelope) return;
    const t = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [envelope?.challenge]);
  useEffect(() => {
    if (!envelope || inactive || envelope.state === "delivered") return;
    const id = window.setInterval(() => { if (!document.hidden) void refresh(envelope).catch(() => {}); }, 12_000);
    return () => window.clearInterval(id);
  }, [envelope?.challenge, envelope?.state, inactive]);
  useEffect(() => { if (envelope) input.current?.focus(); }, [envelope?.challenge]);
  async function send() {
    if (busy) return;
    setError(""); lock(true);
    try {
      const result = await api<Envelope>("auth.request", { email: email.trim() });
      setEnvelope(result); setCode(""); setIssued(Date.now()); setClock(Date.now());
    } catch (e) { setError((e as Error).message); }
    finally { lock(false); }
  }
  async function check() {
    if (!envelope || inactive || busy) return;
    setError(""); lock(true);
    try {
      const result = await api("auth.verify", { challenge: envelope.challenge, code });
      setCode(""); setEnvelope(null); onSigned(result.user);
    } catch (e) {
      setError((e as Error).message); setCode("");
      await refresh(envelope).catch(() => {});
    } finally { lock(false); }
  }
  return (
    <form className="pp-card pp-stack" onSubmit={e => { e.preventDefault(); e.stopPropagation(); void (envelope ? check() : send()); }}>
      <span className="pp-label">Private library · Local rehearsal</span>
      <h2>{envelope ? "Check your inbox" : "Sign in or join"}</h2>
      {!envelope ? <>
        <p>Keep your pup’s photos and projects together. You’ll review before saving, spending credits or paying.</p>
        <label className="pp-field">Test email
          <input required type="email" placeholder="milo@example.test" autoComplete="off" disabled={busy}
            value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        <button className="pp-btn primary" disabled={busy}>{busy ? "Sending…" : "Get my code →"}</button>
        <button className="pp-link" type="button" disabled={busy} onClick={() => setEmail("milo@example.test")}>Use milo@example.test</button>
      </> : <>
        <p>{envelope.masked}{" "}
          <button className="pp-link" type="button" disabled={busy} onClick={() => {
            setEnvelope(null); setCode(""); setError("");
          }}>Change</button>
        </p>
        <p role="status">{notes[expired ? "expired" : envelope.state]}</p>
        {envelope.inbox && !inactive && <div className="pp-strip">
          Test inbox &nbsp; <b style={{letterSpacing:3}}>{envelope.inbox}</b>{" "}
          <button type="button" className="pp-link" disabled={busy} onClick={() => {
            setCode(envelope.inbox!); input.current?.focus();
          }}>Use this code</button>
        </div>}
        {!inactive && <label className="pp-field">One-time code
          <input ref={input} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required
            autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ""))} />
        </label>}
        <div className="pp-row">
          {!inactive && <button className="pp-btn primary" disabled={busy}>Sign in →</button>}
          <button className="pp-link" type="button" disabled={!!wait || busy} onClick={send}>Resend{wait ? " in " + wait + "s" : ""}</button>
        </div>
      </>}
      {error && <p role="alert" className="pp-error">{error}</p>}
      {onCancel && <button type="button" className="pp-link" disabled={busy} onClick={onCancel}>← Back to editing</button>}
      <p className="pp-muted">Use a fictional .test address and sample photos only. This local inbox sends no real email. Anyone using this demo can open a test account.</p>
    </form>
  );
}

export function ResumeBuyer() {
  const box = useRef<HTMLDialogElement>(null);
  const [active, show] = useState(false);
  useEffect(() => {
    const resume = () => {
      if (box.current && !box.current.open) {
        show(true);
        box.current.showModal();
      }
    };
    window.addEventListener("pp-resume-buyer", resume);
    return () => window.removeEventListener("pp-resume-buyer", resume);
  }, []);
  const dismiss = () => box.current?.close();
  return <dialog ref={box} className="pp-resume" aria-label="Resume your session" onClose={()=>show(false)}>
    {active && <>
      <p>Your session ended. Sign in to the same account, then review your changes and try again. Nothing will run automatically.</p>
      <SignIn onCancel={dismiss} onSigned={dismiss}/>
    </>}
  </dialog>;
}
