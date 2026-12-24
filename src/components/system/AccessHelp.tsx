"use client";
import {useState} from "react";
import {api} from "./client";

export function AccessHelp() {
  const [body, setBody] = useState(""), [receipt, setReceipt] = useState("");
  const [result, setResult] = useState<{id:string; reply?:string; receipt?:string} | null>(null);
  const [busy, lock] = useState(false), [error, fail] = useState("");
  async function submit(action:"open"|"read") {
    if (busy) return;
    lock(true); fail("");
    try {
      const r=await api("public.contact",action==="open"?{action,body}:{action,receipt});
      if (action==="open") { setReceipt(r.receipt); setBody(""); }
      setResult(r);
    } catch (e) {fail((e as Error).message);}
    finally { lock(false); }
  }
  return <details className="pp-card" id="login-help">
    <summary className="pp-link">Can’t sign in? Ask the team</summary>
    <div className="pp-stack">
      <p>Describe what went wrong. Leave out names, addresses, payment details and codes. You can check the reply here without signing in.</p>
      <label className="pp-field">What happened?
        <textarea maxLength={650} value={body} onChange={e=>setBody(e.target.value)} placeholder="My new code never arrived."/>
      </label>
      <div><button disabled={busy || body.trim().length<8} className="pp-btn" onClick={()=>submit("open")}>Send a request</button></div>
      {result?.receipt && <p className="pp-strip" role="status">Keep this private reference to read your reply. We can’t show it again after you leave.<br/><strong style={{overflowWrap:"anywhere"}}>{result.receipt}</strong></p>}
      <label className="pp-field">Private reference
        <input autoComplete="off" value={receipt} onChange={e=>{setReceipt(e.target.value);setResult(null);}}/>
      </label>
      <div><button disabled={busy || !receipt.trim()} className="pp-link" onClick={()=>submit("read")}>Check for a reply →</button></div>
      {result && <p role="status">Request {result.id.slice(0,8)} · {result.reply || "Waiting for a reply from the team."}</p>}
      {error && <p className="pp-error" role="alert">{error}</p>}
    </div>
  </details>;
}
