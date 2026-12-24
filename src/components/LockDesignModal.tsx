"use client";

import React, { useState } from "react";
import { X, ShieldCheck, Check, Clock, Truck } from "lucide-react";
import { GIFT_ITEMS_META, TIER_SPECS } from "@/lib/brandData";
import { calculatePricing } from "@/lib/pricingEngine";
import { useStudioStore } from "@/store/useStudioStore";
import { analytics } from "@/lib/analytics";

// Anti-Chargeback Studio Print Proof Check (P3 Spec)
export function LockDesignModal() {
  const open = useStudioStore((s) => s.lockModalOpen);
  const setOpen = useStudioStore((s) => s.setLockModalOpen);
  const setCheckoutModalOpen = useStudioStore((s) => s.setCheckoutModalOpen);
  const petProfile = useStudioStore((s) => s.petProfile);
  const updatePetMeta = useStudioStore((s) => s.updatePetMeta);
  const currentAsset = useStudioStore((s) => s.currentAsset);
  const tierId = useStudioStore((s) => s.tierId);
  const addons = useStudioStore((s) => s.addons);
  const promoCode = useStudioStore((s) => s.promoCode);
  const pricingRegime = useStudioStore((s) => s.pricingRegime);

  const [confirmed, setConfirmed] = useState(false);

  if (!open) return null;

  const spec = TIER_SPECS[tierId];
  const pricing = calculatePricing({ tierId, addons, promoCode, pricingRegime });

  const handleLockAndContinue = () => {
    if (!confirmed) return;
    analytics.track("design_locked", {
      tier: tierId,
      totalUsd: pricing.totalUsd,
      isDemo: petProfile.isDemoPet,
    });
    setOpen(false);
    setConfirmed(false);
    setCheckoutModalOpen(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#272D37]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Studio Print Proof Check"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#25AAB8]/12 px-2.5 py-0.5 text-xs font-bold text-[#1E929E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Studio Print Proof Check
            </span>
            <h2 className="mt-2 font-display text-xl font-bold text-[#272D37]">
              Review &amp; Lock {petProfile.petName}&apos;s Custom Box
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-[#525965] hover:bg-[#EFECE6]"
            aria-label="Close proof check"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Big Spell-Check Box + Design Snapshot */}
        <div className="mt-4 flex flex-col gap-4 rounded-xl border border-[#272D37]/15 bg-[#F8F7F4] p-4 sm:flex-row sm:items-center">
          {currentAsset && (
            <img
              src={currentAsset.posterPreviewUrl}
              alt={`${petProfile.petName} locked print proof`}
              className="h-28 w-24 shrink-0 rounded-lg border border-[#272D37]/15 object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[11px] font-semibold text-[#525965]">
              SPELL CHECK (EDITABLE RIGHT HERE)
            </div>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                maxLength={18}
                value={petProfile.petName}
                onChange={(e) => updatePetMeta({ petName: e.target.value })}
                className="w-40 rounded-lg border border-[#272D37]/25 bg-white px-2.5 py-1 font-display text-lg font-bold uppercase text-[#272D37]"
              />
              <span className="font-mono text-sm font-bold text-[#DB4B3D]">
                · EST. {petProfile.estYear || "2022"}
              </span>
            </div>
            <p className="mt-2 text-xs text-[#525965]">
              <strong>{spec.name}</strong> ({spec.itemIds.length} custom items):{" "}
              {spec.itemIds.map((id) => GIFT_ITEMS_META[id].shortLabel).join(", ")}
            </p>
          </div>
        </div>

        {/* Transparent Fulfillment & Anti-Chargeback Expectations (R2/R6 Spec) */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#272D37]/10 p-3 text-xs">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#25AAB8]" />
            <div>
              <div className="font-bold text-[#272D37]">12-Hour Free Edit Window</div>
              <p className="mt-0.5 text-[#525965]">
                Free name/photo edits or full cancellation within 12 hours before studio printing begins.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2.5 rounded-xl border border-[#272D37]/10 p-3 text-xs">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-[#5DA34E]" />
            <div>
              <div className="font-bold text-[#272D37]">10–14d Duty-Free US DDP</div>
              <p className="mt-0.5 text-[#525965]">
                2–4d crafting + 7–10d tracked delivery ($0 surprise customs; tracking pauses 2–3d at handoff).
              </p>
            </div>
          </div>
        </div>

        {/* Mandatory Unchecked Proof-of-Approval Checkbox */}
        <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-[#272D37]/20 bg-[#FFFDFB] p-3.5 text-xs text-[#272D37]">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[#DB4B3D]"
          />
          <span>
            I&apos;ve double-checked <strong>{petProfile.petName.toUpperCase()}</strong>&apos;s
            spelling &amp; live 3D design preview, and understand custom boxes begin production
            after 12 hours (30-day free remake if damaged or misprinted).
          </span>
        </label>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-xl border border-[#272D37]/20 px-4 py-3 text-xs font-bold text-[#272D37] hover:bg-[#EFECE6]"
          >
            Back to Edit
          </button>
          <button
            type="button"
            disabled={!confirmed}
            onClick={handleLockAndContinue}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#DB4B3D] py-3 text-sm font-bold text-white transition-colors hover:bg-[#BF3B2E] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-4 w-4" />
            <span>Lock Design &amp; Continue to Checkout (${pricing.totalUsd.toFixed(2)})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
