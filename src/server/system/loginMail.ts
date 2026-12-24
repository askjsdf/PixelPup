import { need } from "./db";

export type Delivery = "accepted" | "delivered" | "delayed" | "failed" | "unknown";
export type Receipt = { state: Delivery; remoteId?: string; attempts: number };
export type MailChannel = {
  name: "local" | "resend";
  accepts: (email: string) => boolean;
  send: (email: string, code: string, token: string) => Promise<Receipt>;
  status: (remoteId: string) => Promise<Delivery>;
};

const emailPattern = /^[a-z0-9](?:[a-z0-9_+.\-]{0,62}[a-z0-9_+\-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const validEmail = (email: string) => emailPattern.test(email) && !email.includes("..");
export const localMail: MailChannel = {
  name: "local",
  accepts: email => email.endsWith(".test") && validEmail(email),
  async send() { return { state: "delivered", attempts: 1 }; },
  async status() { return "delivered"; },
};

const mailUrl = "https://api.resend.com/emails";
const remotePattern = /^[a-f0-9-]{36}$/i;
type Config = { from: string; recipients: string[]; key: string };

// A locked, two-recipient staging adapter. The HTTP route cannot supply configuration.
// The transport seam allows a fully offline contract test, including ambiguous replies.
export function resendMail(config: Config, transport: typeof fetch): MailChannel {
  const { from, key } = config;
  const recipients = new Set(config.recipients);
  need(validEmail(from) && recipients.size === 2 && [...recipients].every(validEmail)
    && !!key && !/\s/.test(key), "Incomplete test mail configuration.", 503);
  const headers = { Authorization: "Bearer " + key, "Content-Type": "application/json" };
  return {
    name: "resend",
    accepts: email => recipients.has(email),
    async send(email, code, token) {
      need(recipients.has(email) && /^\d{6}$/.test(code) && remotePattern.test(token), "Mail unavailable.", 403);
      const body = JSON.stringify({ from, to: [email], subject: "Your PixelPup sign-in code",
        text: "Your one-time PixelPup code is " + code + ". It expires in 10 minutes.\n\nOnly the newest code works. If you didn’t ask for this email, you can ignore it.\n\nCaptain · PixelPup" });
      // Retry only a definitive rate rejection, with the same request and deduplication key.
      for (let attempts = 1; ; attempts++) {
        try {
          const res = await transport(mailUrl, { method: "POST", redirect: "error", cache: "no-store",
            signal: AbortSignal.timeout(5000), headers: { ...headers, "Idempotency-Key": "login/" + token }, body });
          if (res.status === 429 && attempts === 1 && res.headers.get("retry-after") === "0") {
            await res.body?.cancel(); continue;
          }
          if (!res.ok) {
            await res.body?.cancel();
            return { state: res.status >= 500 || res.status === 408 ? "unknown" : "failed", attempts };
          }
          const { id } = await res.json();
          return typeof id === "string" && remotePattern.test(id)
            ? { state: "accepted", remoteId: id, attempts } : { state: "unknown", attempts };
        } catch { return { state: "unknown", attempts }; }
      }
    },
    async status(remoteId) {
      if (!remotePattern.test(remoteId)) return "unknown";
      try {
        const res = await transport(mailUrl + "/" + remoteId, { headers, cache: "no-store",
          redirect: "error", signal: AbortSignal.timeout(4000) });
        if (!res.ok) return "unknown";
        const data = await res.json();
        if (data.id !== remoteId) return "unknown";
        switch (data.last_event) {
          case "delivered": case "clicked": case "opened": return "delivered";
          case "delivery_delayed": return "delayed";
          case "sent": case "queued": return "accepted";
          case "bounced": case "complained": case "failed": case "canceled": case "suppressed": return "failed";
          default: return "unknown";
        }
      } catch { return "unknown"; }
    },
  };
}
export function loginChannel(env = process.env): MailChannel {
  if (env.PP_MODE === "local" && (!env.PP_SEND_MAIL || env.PP_SEND_MAIL === "0")) return localMail;
  need(env.PP_MODE === "staging" && env.PP_SEND_MAIL === "1" && !env.PP_TEST, "Mail channel disabled.", 503);
  const recipients = (env.PP_LOGIN_RECIPIENTS || "").split(",").map(x => x.trim().toLowerCase());
  need(recipients.length === 2 && recipients.every(x => !x.endsWith(".test")), "Test addresses required.", 503);
  return resendMail({ from: env.PP_LOGIN_FROM || "", recipients, key: env.PP_LOGIN_MAIL_KEY || "" }, fetch);
}
