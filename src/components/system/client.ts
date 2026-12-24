export const localPageId = Math.random().toString(36).slice(2);
let expected: string | undefined;
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T = any>(op: string, data: unknown = {}): Promise<T> {
  const r = await fetch("/api/system/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, data, expected }),
    cache: "no-store",
    credentials: "same-origin",
  });
  const response = await r.json().catch(() => null);
  if (!r.ok || !response?.ok) {
    if (r.status === 401 && !location.pathname.startsWith("/account")) {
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
  if (op === "me" || op === "auth.verify") expected = response.result?.user?.id;
  if (op === "auth.logout") expected = undefined;
  if ((op === "auth.verify" || op === "auth.logout") && typeof BroadcastChannel !== "undefined") {
    const bus = new BroadcastChannel("pp-local-auth");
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
