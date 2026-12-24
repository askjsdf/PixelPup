"use client";
import { useState, useEffect } from "react";
import { api } from "./client";
export const system = process.env.NEXT_PUBLIC_PP_SYSTEM === "yes";
let cache: Promise<any> | null = null;
let loaded = 0;
export function useStore() {
  const [store, set] = useState<any>();
  useEffect(() => {
    if (!system) return;
    const fetchStore = () => {
      if (!cache || Date.now() - loaded > 8000) {
        loaded = Date.now();
        cache = api("catalog").catch(() => {
          cache = null;
          return null;
        });
      }
      void cache?.then(set);
    };
    fetchStore();
    window.addEventListener("focus", fetchStore);
    return () => window.removeEventListener("focus", fetchStore);
  }, []);
  return store;
}
const usd = (cents: number) => "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
export function Price({ tier, fallback }: { tier?: string; fallback: number }) {
  const s = useStore();
  if (!system)
    return (
      <>
        {tier ? "" : "From "}
        {usd(fallback * 100)}
      </>
    );
  if (!s) return <>…</>;
  const prices = s.boxes.filter((b: any) => b.enabled && (!tier || b.tier === tier)).map((b: any) => b.price);
  return <>{prices.length ? (tier ? "" : "From ") + usd(Math.min(...prices)) : "Paused"}</>;
}
export function OrderLink({ tier }: { tier: string }) {
  const s = useStore(),
    b = s?.boxes.find((b: any) => b.tier === tier);
  return system && b?.enabled ? (
    <a className="text-link" href={"/checkout/?tier=" + tier}>
      Build my box ↗
    </a>
  ) : null;
}
export function Extras({ area }: { area: string }) {
  const [posts, set] = useState<any[]>([]);
  const store = useStore();
  useEffect(() => {
    if (!system) return;
    void api("public.visit", { area }).catch(() => {});
    let active = true;
    const refresh = () =>
      api("public.posts")
        .then((data) => {
          if (active) set(data.filter((p: any) => p.type === area));
        })
        .catch(() => set([]));
    void refresh();
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
    };
  }, [area]);
  if (!system) return null;
  const local = store?.boxes.filter((b: any) => b.enabled) || [];
  return (
    <>
      {area === "home" && (
        <section
          className="pp-inner pp-start-here"
          style={{
            marginBlock: "3.5vw",
            borderBlock: "2px solid",
            paddingBlock: 22,
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 20,
          }}
        >
          <img alt="" src="/captain/designer.webp" width="104" style={{ mixBlendMode: "multiply" }} />
          <div style={{ flex: "1 1 260px" }}>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                fontSize: "clamp(24px,2.6vw,42px)",
                lineHeight: 1.05,
              }}
            >
              One face. Six reactions.
            </h2>
            <p>Preview a portrait for free. Unlock the files or make a sticker pack with credits.</p>
          </div>
          <a className="studio-cta" href="/skills/">
            See what’s inside ↗
          </a>
          <a className="text-link" href="/account/">
            My pups ↗
          </a>
        </section>
      )}
      {area === "boxes" && (
        <section className="pp-inner" style={{ marginBlock: 38 }}>
          <h2 className="headline">Build a box</h2>
          <p>Local checkout · US dollars · No real charges or shipments</p>
          {local.map((b: any) => (
            <div
              key={b.tier}
              style={{
                display: "flex",
                gap: 16,
                alignItems: "center",
                flexWrap: "wrap",
                borderBottom: "2px solid",
                paddingBlock: 20,
              }}
            >
              <div style={{ flex: "1 1 240px" }}>
                <strong>
                  {b.name} · {usd(b.price)} · {b.gift} credits
                </strong>
                <p>
                  {b.items.map((k: string) => store.skus.find((s: any) => s.key === k)?.name).join(" · ")}
                </p>
              </div>
              <OrderLink tier={b.tier} />
            </div>
          ))}
        </section>
      )}
      {posts.map((p) => (
        <article
          key={p.id}
          className="pp-inner"
          style={{ display: "flex", flexWrap: "wrap", gap: 28, paddingBlock: 40, borderTop: "2px solid" }}
        >
          {p.cover && (
            <img
              alt={p.alt}
              src={p.cover}
              style={{
                maxWidth: "min(330px,100%)",
                maxHeight: 330,
                objectFit: "contain",
                mixBlendMode: "multiply",
              }}
            />
          )}
          <div style={{ flex: "1 1 320px", alignSelf: "center" }}>
            <small>{p.source}</small>
            <h2 className="headline" style={{ fontSize: "clamp(32px,4vw,64px)" }}>
              {p.title}
            </h2>
            <p style={{ whiteSpace: "pre-line", marginBlock: 18 }}>{p.body}</p>
            {p.tier && <OrderLink tier={p.tier} />}
          </div>
        </article>
      ))}
    </>
  );
}
