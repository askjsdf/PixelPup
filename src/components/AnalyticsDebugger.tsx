"use client";

import React, { useEffect, useState } from "react";
import { Activity, X } from "lucide-react";
import { analytics } from "@/lib/analytics";
import { FunnelEvent } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";

export function AnalyticsDebugger() {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<FunnelEvent[]>([]);
  const pricingRegime = useStudioStore((s) => s.pricingRegime);
  const setPricingRegime = useStudioStore((s) => s.setPricingRegime);

  useEffect(() => {
    setEvents(analytics.getEvents());
    const unsub = analytics.subscribe((evts) => setEvents(evts));
    if (window.location.search.includes("debug=1")) setOpen(true);
    return unsub;
  }, []);

  return (
    <div className="fixed bottom-20 right-4 z-40 lg:bottom-5">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#272D37]/20 bg-[#272D37] px-3.5 py-2 font-mono text-[11px] font-bold text-white shadow-lg hover:bg-[#DB4B3D]"
          title="Open Funnel Analytics & Pricing Shield Debugger"
        >
          <Activity className="h-3.5 w-3.5 text-[#25AAB8]" />
          <span>Funnel ({events.length})</span>
        </button>
      ) : (
        <div className="w-80 rounded-2xl border border-[#272D37]/20 bg-[#272D37] p-4 text-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/15 pb-2.5">
            <span className="font-mono text-xs font-bold text-[#25AAB8]">
              CEO Dev Inspector · Mock AI
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-white/70 hover:bg-white/10"
              aria-label="Close debugger"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 1-Click Q4/CBP Tariff Shield Price Switcher (R8 Spec) */}
          <div className="mt-3 rounded-lg bg-white/8 p-2.5 text-[11px]">
            <div className="font-semibold text-white/80">Pricing Regime Switch (R8):</div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setPricingRegime("launch_standard")}
                className={`rounded py-1 font-mono font-bold ${
                  pricingRegime === "launch_standard"
                    ? "bg-[#5DA34E] text-white"
                    : "bg-white/10 text-white/70"
                }`}
              >
                $79/$89/$119
              </button>
              <button
                type="button"
                onClick={() => setPricingRegime("q4_cbp_shield")}
                className={`rounded py-1 font-mono font-bold ${
                  pricingRegime === "q4_cbp_shield"
                    ? "bg-[#DB4B3D] text-white"
                    : "bg-white/10 text-white/70"
                }`}
              >
                Q4/CBP $89/$129
              </button>
            </div>
          </div>

          <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto font-mono text-[10px]">
            {events.length === 0 ? (
              <div className="text-white/50">Interact with the page to log funnel events…</div>
            ) : (
              events.map((evt) => (
                <div key={evt.id} className="rounded bg-black/30 px-2 py-1.5">
                  <div className="font-bold text-[#DAD667]">{evt.name}</div>
                  <div className="truncate text-white/70">{JSON.stringify(evt.payload)}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
