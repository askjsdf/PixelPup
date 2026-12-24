"use client";

import React, { useState } from "react";
import { X, Sparkles, Download, Check } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

// Peak-emotion Optimistic Soft-Gate (P3 Spec):
// Never fires on Page Load — triggers when unlocking Style #2/#3, HD Phone Wallpaper, or Bandana Try-On.
export function LeadGateModal() {
  const open = useStudioStore((s) => s.leadGateOpen);
  const close = useStudioStore((s) => s.closeLeadGate);
  const submitLeadEmail = useStudioStore((s) => s.submitLeadEmail);
  const petName = useStudioStore((s) => s.petProfile.petName);
  const currentAsset = useStudioStore((s) => s.currentAsset);
  const triggerReason = useStudioStore((s) => s.leadGateTriggerReason);

  const [email, setEmail] = useState("");
  const [error, setError] = useState("");

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Please enter a valid email address so we can send your HD wallpaper.");
      return;
    }
    setError("");
    await submitLeadEmail(cleaned);
  };

  const titleMap = {
    style: `Unlock All 3 Studio Styles for ${petName}`,
    wallpaper: `Download ${petName}'s Free HD Lock-Screen Wallpaper`,
    tryon: `Unlock ${petName}'s Custom Bandana Try-On`,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#272D37]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Unlock all studio styles and free phone wallpaper"
    >
      <div className="relative grid w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-12">
        <button
          type="button"
          onClick={close}
          className="absolute right-3 top-3 z-10 rounded-full bg-white/90 p-1.5 text-[#525965] hover:bg-[#EFECE6] hover:text-[#272D37]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Left: Live Phone Lock-Screen Wallpaper Preview */}
        <div className="flex flex-col items-center justify-center bg-[#272D37] p-6 text-center md:col-span-5">
          <div className="relative w-44 overflow-hidden rounded-[26px] border-4 border-[#3E4654] bg-[#1A1F27] shadow-xl">
            <div className="absolute left-0 right-0 top-3 z-10 text-center text-white drop-shadow">
              <div className="font-mono text-[10px] opacity-85">TUESDAY · DEC 23</div>
              <div className="font-display text-2xl font-bold leading-none">9:41</div>
            </div>
            {currentAsset ? (
              <img
                src={currentAsset.posterPreviewUrl}
                alt={`${petName} phone wallpaper preview`}
                className="aspect-[9/16] w-full object-cover"
              />
            ) : (
              <div className="aspect-[9/16] w-full bg-[#25AAB8]/30" />
            )}
          </div>
          <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-white/80">
            <Download className="h-3.5 w-3.5 text-[#25AAB8]" />
            Free HD phone wallpaper included
          </span>
        </div>

        {/* Right: Soft-Gate Email Form */}
        <div className="p-6 sm:p-7 md:col-span-7">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#25AAB8]/12 px-3 py-1 text-xs font-bold text-[#1E929E]">
            <Sparkles className="h-3.5 w-3.5" />
            Instant Studio Unlock · $0
          </span>
          <h2 className="mt-3 font-display text-xl font-bold text-[#272D37] sm:text-2xl">
            {titleMap[triggerReason]}
          </h2>
          <p className="mt-2 text-sm text-[#525965]">
            Enter your email to unlock everything immediately in your 3D box plus save{" "}
            <strong className="text-[#DB4B3D]">10% OFF (WELCOME10)</strong> on your first order.
          </p>

          <ul className="mt-4 space-y-1.5 text-xs font-medium text-[#272D37]">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#5DA34E]" />
              Unlock Storybook Gouache &amp; Varsity Vintage styles instantly
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#5DA34E]" />
              Unlock {petName}&apos;s live Bandana Try-On &amp; free HD wallpaper
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#5DA34E]" />
              Auto-apply 10% OFF (keeps FREE shipping on $99+ orders)
            </li>
          </ul>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div>
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#272D37]/20 px-4 py-3 text-sm text-[#272D37] placeholder:text-[#525965]/60"
              />
              {error && <p className="mt-1 text-xs font-medium text-[#DB4B3D]">{error}</p>}
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#DB4B3D] py-3 text-sm font-bold text-white transition-colors hover:bg-[#BF3B2E]"
            >
              Unlock All Styles &amp; Claim 10% Off
            </button>
          </form>

          <button
            type="button"
            onClick={close}
            className="mt-3 w-full text-center text-xs font-medium text-[#525965] underline hover:text-[#272D37]"
          >
            No thanks, keep designing with Modern Editorial
          </button>
        </div>
      </div>
    </div>
  );
}
