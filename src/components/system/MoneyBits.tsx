"use client";

import { useState, type ReactNode } from "react";
import { api } from "./client";

export const usd = (cents: number, iso = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: iso }).format(cents / 100);
export const when = (value: string) =>
  value
    ? new Date(value).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      }) + " UTC"
    : "—";
export const brief = (value: string) => "#" + value.slice(0, 8).toUpperCase();
export const errorText = (err: unknown) =>
  err instanceof Error ? err.message : "That didn’t go through. Please try again.";
export const statusText: Record<string, string> = {
  open: "Awaiting payment",
  pending: "Confirming",
  paid: "Paid",
  review: "Under review",
  closed: "Closed",
  refunded: "Refunded",
  partial: "Partially refunded",
  cancel: "Cancelled",
  decline: "Declined",
  success: "Received",
  requested: "Requested",
  succeeded: "Refunded",
  declined: "Declined",
  failed: "Failed",
};
export function returnPath() {
  const value = new URLSearchParams(window.location.search).get("returnTo");
  if (!value) return "/create/";
  try {
    const to = new URL(value, window.location.origin);
    if (
      to.origin === window.location.origin &&
      /^\/(create|studio|account|boxes|checkout|orders)\/?$/.test(to.pathname)
    )
      return to.pathname + to.search + to.hash;
  } catch {}
  return "/create/";
}
export function Pair({ name, children, strong }: { name: ReactNode; children: ReactNode; strong?: boolean }) {
  return (
    <div
      className="pp-row"
      style={{
        justifyContent: "space-between",
        borderTop: "1px solid var(--pp-border)",
        paddingTop: 10,
        fontSize: strong ? "1.22rem" : undefined,
      }}
    >
      <span>{name}</span>
      <strong>{children}</strong>
    </div>
  );
}

export function MoneyArt({ name }: { name: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        background: "url(/captain/" + name + ".webp) center / contain no-repeat",
        width: "clamp(78px, 12vw, 135px)",
        aspectRatio: "1",
        flexShrink: 0,
      }}
    />
  );
}
export function Appeal({ serial }: { serial: string }) {
  const [submitted, setSubmitted] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <details>
      <summary style={{ cursor: "pointer" }}>Report a credit issue</summary>
      {submitted ? (
        <p role="status">Thanks. We sent this entry to the team for review.</p>
      ) : (
        <form
          className="pp-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const reason = new FormData(event.currentTarget).get("reason");
            setBusy(true);
            setError("");
            try {
              await api("money.appeal", { serial, reason });
              setSubmitted(true);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="pp-field">
            What happened?
            <textarea
              required
              minLength={4}
              maxLength={450}
              name="reason"
              placeholder="No card numbers or personal details, please."
            />
          </label>
          <div>
            <button disabled={busy} className="pp-btn small">
              Send for review
            </button>
          </div>
          {error && (
            <p role="alert" className="pp-error">
              {error}
            </p>
          )}
        </form>
      )}
    </details>
  );
}
