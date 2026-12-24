import { isChatReply, type ChatRequest, type ChatReply } from "./captainChat";

// An existing Python preview can keep serving out/ on 3011. Only the explicit
// local build at that exact origin can talk to the two permitted loopback ports.
const mode = process.env.NEXT_PUBLIC_CAPTAIN_MODE;
const paired = mode === "loopback" && typeof window !== "undefined" &&
  window.location.origin === "http://127.0.0.1:3011";
export const offline = mode !== "server" && !paired;
const endpoints = paired
  ? ["http://127.0.0.1:3013/api/captain/", "http://127.0.0.1:3015/api/captain/"]
  : ["/api/captain/"];
let activeEndpoint = paired ? undefined : endpoints[0];
const options = { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" } as const;

export async function guideAvailable(signal: AbortSignal) {
  if (offline) return false;
  // Probe with GET only. Never replay a visitor's POST on a second endpoint.
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, { ...options, signal });
      if (!response.ok) continue;
      const info = await response.json();
      if (info?.service !== "pixelpup-captain-v1" ||
        (paired && info.version !== process.env.NEXT_PUBLIC_CAPTAIN_VERSION)) continue;
      activeEndpoint = endpoint;
      return info.enabled === true;
    } catch (error) {
      if (signal.aborted || !paired) throw error;
    }
  }
  if (paired) activeEndpoint = undefined;
  throw new Error("unreachable");
}

type LiveReply = ChatReply & { source: "guide" | "ai" };

export async function sendQuestion(message: ChatRequest, signal: AbortSignal): Promise<LiveReply> {
  if (offline) throw new Error("offline");
  if (!activeEndpoint) throw new Error("unreachable");
  const response = await fetch(activeEndpoint, {
    ...options, method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message),
  });
  if (!response.ok) {
    if (response.status === 429) throw new Error("busy");
    if (response.status === 502 || response.status === 504) throw new Error("provider");
    throw new Error("unreachable");
  }
  const data = await response.json();
  const source = data?.source;
  if (!isChatReply(data) || (source !== "guide" && source !== "ai")) throw new Error("invalid");
  return { text: data.text, mood: data.mood, source };
}
