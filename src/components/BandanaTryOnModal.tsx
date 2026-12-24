"use client";

import React from "react";
import { X, Sparkles, Download } from "lucide-react";
import { useStudioStore } from "@/store/useStudioStore";

// "Try Bandana on Your Pup" Interactive Modal
// Today: renders instant canvas bandana composite from clientStylizer.ts
// Tomorrow: 1-line switch to Nano Banana 3 / Kontext Pro $0.034 real photo try-on!
export function BandanaTryOnModal() {
  const open = useStudioStore((s) => s.tryOnModalOpen);
  const setOpen = useStudioStore((s) => s.setTryOnModalOpen);
  const currentAsset = useStudioStore((s) => s.currentAsset);
  const petName = useStudioStore((s) => s.petProfile.petName);
  const isDemo = useStudioStore((s) => s.petProfile.isDemoPet);
  const setUploadModalOpen = useStudioStore((s) => s.setUploadModalOpen);

  if (!open || !currentAsset) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#272D37]/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Pet Bandana Try-On Preview"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#DB4B3D]/10 px-2.5 py-0.5 text-xs font-bold text-[#DB4B3D]">
              <Sparkles className="h-3.5 w-3.5" />
              Interactive Bandana Try-On
            </span>
            <h2 className="mt-2 font-display text-xl font-bold text-[#272D37]">
              See {petName} Wearing the Custom Tie-On Bandana
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-[#525965] hover:bg-[#EFECE6]"
            aria-label="Close try-on preview"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="overflow-hidden rounded-xl border border-[#272D37]/12 bg-[#F8F7F4]">
            <div className="border-b border-[#272D37]/10 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#525965]">
              Studio Portrait
            </div>
            <img
              src={currentAsset.posterPreviewUrl}
              alt={`${petName} studio portrait`}
              className="aspect-square w-full object-cover"
            />
          </div>
          <div className="overflow-hidden rounded-xl border-2 border-[#25AAB8] bg-[#F8F7F4]">
            <div className="flex items-center justify-between border-b border-[#25AAB8]/20 bg-[#25AAB8]/10 px-3 py-1.5 font-mono text-[11px] font-bold text-[#1E929E]">
              <span>Wearing Custom Bandana</span>
              <span>One-Size Fit</span>
            </div>
            <img
              src={currentAsset.tryOnPreviewUrl}
              alt={`${petName} wearing custom bandana`}
              className="aspect-square w-full object-cover"
            />
          </div>
        </div>

        <p className="mt-3 text-xs text-[#525965]">
          Adjustable breathable tie-on fit (10lb–75lb pups · zero sizing returns). Tomorrow&apos;s live AI studio upgrade drapes this exact printed bandana photo-realistically onto your uploaded dog photo.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <a
            href={currentAsset.posterPreviewUrl}
            download={`pixelpup-${petName.toLowerCase()}-wallpaper.jpg`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#272D37]/20 px-4 py-2.5 text-xs font-bold text-[#272D37] hover:bg-[#EFECE6]"
          >
            <Download className="h-4 w-4 text-[#25AAB8]" />
            <span>Save Free Wallpaper</span>
          </a>
          <div className="flex items-center gap-2">
            {isDemo && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setUploadModalOpen(true);
                }}
                className="rounded-xl bg-[#DB4B3D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#BF3B2E]"
              >
                Upload My Dog to Try On
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl bg-[#272D37] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1A1F27]"
            >
              Back to 3D Box
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
