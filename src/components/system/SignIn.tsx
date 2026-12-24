"use client";
import { useState, useEffect } from "react";
import { api } from "./client";
export default function SignIn({
  onSigned,
  staff = false,
}: {
  staff?: boolean;
  onSigned: (user: any) => void;
}) {
  const [email, setEmail] = useState(""),
    [envelope, setEnvelope] = useState<any>(null),
    [code, setCode] = useState(""),
    [key, setKey] = useState("");
  const [error, setError] = useState(""),
    [wait, setWait] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const send = async () => {
    setError("");
    setBusy(true);
    try {
      setEnvelope(await api("auth.request", { email }));
      setCode("");
      setWait(60);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const check = async () => {
    setError("");
    setBusy(true);
    try {
      const result = await api("auth.verify", { challenge: envelope.challenge, code, key });
      setCode("");
      setKey("");
      setEnvelope(null);
      onSigned(result.user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="pp-card pp-stack"
      onSubmit={(e) => {
        e.preventDefault();
        void (envelope ? check() : send());
      }}
    >
      <span className="pp-label">Private library · Local demo</span>
      <h2>{envelope ? "Check your test inbox" : staff ? "Staff sign-in" : "Sign in or join"}</h2>
      {!envelope ? (
        <>
          <p>
            Use a made-up address ending in <b>.test</b>. We’ll save your projects here. No real email will be
            sent.
          </p>
          <label className="pp-field">
            Test email
            <input
              required
              type="email"
              placeholder="milo@example.test"
              autoComplete="off"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button className="pp-btn primary" disabled={busy}>
            Get my code →
          </button>
          {staff ? (
            <>
              <button className="pp-link" type="button" onClick={() => setEmail("owner@pixelpup.test")}>
                Use owner@pixelpup.test
              </button>
              <p className="pp-muted">
                员工需额外输入本机口令。请使用 web 目录下的“打开PixelPup后台.command”读取。
              </p>
            </>
          ) : (
            <button className="pp-link" type="button" onClick={() => setEmail("milo@example.test")}>
              Use milo@example.test
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            {email.slice(0, 1)}•••@{email.split("@")[1]}{" "}
            <button
              className="pp-link"
              type="button"
              onClick={() => {
                setEnvelope(null);
                setError("");
                setKey("");
              }}
            >
              Change
            </button>
          </p>
          <div className="pp-strip">
            Test inbox &nbsp; <b style={{ letterSpacing: 3 }}>{envelope.inbox}</b>
            <br />
            <button type="button" className="pp-link" onClick={() => setCode(envelope.inbox)}>
              Use this code
            </button>{" "}
            · Good for 10 minutes
          </div>
          <label className="pp-field">
            One-time code
            <input
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
          {envelope.staff && (
            <label className="pp-field">
              Local staff key
              <input
                type="password"
                autoComplete="off"
                required
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
          )}
          <div className="pp-row">
            <button className="pp-btn primary" disabled={busy}>
              Sign in →
            </button>
            <button className="pp-link" type="button" disabled={!!wait || busy} onClick={send}>
              Resend{wait ? " in " + wait + "s" : ""}
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="pp-error">
          {error}
        </p>
      )}
      <p className="pp-muted">
        Use fictional data only. Anyone with access to this local demo can sign in to a test buyer account.
      </p>
    </form>
  );
}
