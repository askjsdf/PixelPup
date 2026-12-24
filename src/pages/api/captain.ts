import type { NextApiRequest, NextApiResponse } from "next";
import { fetch, EnvHttpProxyAgent } from "undici";
import { chatMessages, fixedReply, parseRequest, readReply } from "../../server/captain";

export const config = { api: { bodyParser: { sizeLimit: "24kb" } } };
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY
  ? new EnvHttpProxyAgent() : undefined;

// Single-process preview. Never key this on an untrusted forwarding header.
const windows = new Map<string, {until: number; count: number}>();
let busy = 0;
function tooMany(address: string) {
  const now = Date.now();
  for (const [ip, entry] of windows) if (entry.until <= now) windows.delete(ip);
  const entry = windows.get(address) ?? { until: now + 60_000, count: 0 };
  if (busy >= 4 || entry.count >= 15 || windows.size >= 1000) return true;
  entry.count++;
  windows.set(address, entry);
  return false;
}

export default async function captain(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const { origin, host } = req.headers;
  const paired = (host === "127.0.0.1:3013" || host === "127.0.0.1:3015") && origin === "http://127.0.0.1:3011";
  if (paired) {
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return res.status(204).end();
  } else if ((origin && origin !== "http://" + host && origin !== "https://" + host) ||
      req.headers["sec-fetch-site"] === "cross-site") return res.status(403).end();

  const key = process.env.DEEPSEEK_API_KEY;
  const enabled = !!key && process.env.CAPTAIN_AI !== "0";
  if (req.method === "GET") return res.status(200).json({ service: "pixelpup-captain-v1", version: process.env.NEXT_PUBLIC_CAPTAIN_VERSION, enabled });
  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).end();
  }
  if (!enabled) return res.status(503).end();
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) return res.status(415).end();
  const request = parseRequest(req.body);
  if (!request) return res.status(400).end();
  if (tooMany(req.socket.remoteAddress ?? "unknown")) {
    res.setHeader("Retry-After", "60");
    return res.status(429).end();
  }
  const fixed = fixedReply(request);
  if (fixed) return res.status(200).json({ ...fixed, source: "guide" });

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 16_000);
  const cancel = () => abort.abort();
  res.once("close", cancel);
  busy++;
  try {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST", redirect: "error", dispatcher: proxy, signal: abort.signal,
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
        thinking: { type: "disabled" },
        messages: chatMessages(request),
        max_tokens: 320, stream: false,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      // Numeric status only. Never log prompts, request headers or upstream bodies.
      console.warn("Captain provider status", response.status);
      return res.status(response.status === 429 ? 429 : 502).end();
    }
    const result = await response.json() as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] };
    const content = result?.choices?.[0]?.message?.content;
    const answer = result?.choices?.[0]?.finish_reason === "stop" && typeof content === "string" && readReply(content, request);
    if (!answer) {
      console.warn("Captain response rejected", typeof content === "string" && content.trim() ? "format" : "empty");
      return res.status(502).end();
    }
    return res.status(200).json({ ...answer, source: "ai" });
  } catch (error) {
    const code = (error as {cause?: {code?: string}})?.cause?.code;
    if (!res.destroyed) console.warn("Captain transport", code && /^[A-Z_0-9]{3,40}$/.test(code) ? code : abort.signal.aborted ? "timeout" : "invalid");
    if (!res.destroyed) res.status(abort.signal.aborted ? 504 : 502).end();
  } finally {
    busy--;
    clearTimeout(timer);
    res.off("close", cancel);
  }
}
