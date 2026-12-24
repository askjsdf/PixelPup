export const localPageId = Math.random().toString(36).slice(2);
export const staffPage = () => typeof location !== "undefined" && /^\/admin(?:\/|$)/.test(location.pathname);
const identities: Partial<Record<"staff" | "buyer", string>> = {};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = any>(op: string, data: unknown = {}): Promise<T> {
  const scope = staffPage() ? "staff" : "buyer";
  const r = await fetch("/api/system/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, data, scope, expected: identities[scope] }),
    cache: "no-store",
    credentials: "same-origin",
  });
  const response = await r.json().catch(() => null);
  if (!r.ok || !response?.ok) {
    if (scope === "staff" && r.status === 428) window.dispatchEvent(new Event("pp-staff-renew"));
    if (scope === "staff" && r.status === 401) location.replace("/admin/");
    else if (scope==="buyer" && r.status===401 && identities.buyer && !op.startsWith("auth.")) {
      // Never automatically replay a save, order, payment or generation after authentication.
      window.dispatchEvent(new CustomEvent("pp-resume-buyer"));
    } else if (r.status === 401 && !location.pathname.startsWith("/account")) {
      location.assign("/account/?returnTo=" + encodeURIComponent(location.pathname + location.search));
    }
    throw new ApiError(
      response?.error ||
        (r.status === 413
          ? "This file is too large."
          : "Could not connect. Check your connection and retry."),
      r.status,
    );
  }
  const login = op === "auth.verify" || op === "staff.login";
  const logout = op === "auth.logout" || op === "staff.logout";
  if (scope==="buyer" && op==="me" && identities.buyer && !response.result?.user) {
    window.dispatchEvent(new CustomEvent("pp-resume-buyer"));
    throw new ApiError("Sign in again to continue. Your changes haven’t been submitted.",401);
  }
  if (op === "me" || login) identities[scope] = response.result?.user?.id;
  if (logout) delete identities[scope];
  if ((login || logout) && typeof BroadcastChannel !== "undefined") {
    const bus = new BroadcastChannel(scope === "staff" ? "pp-staff-auth" : "pp-local-auth");
    bus.postMessage(localPageId);
    bus.close();
  }
  return response.result as T;
}
export function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("We could not open this file."));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}
