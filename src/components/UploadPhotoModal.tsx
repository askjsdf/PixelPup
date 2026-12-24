"use client";

import React, { useRef, useState } from "react";
import { Upload, X, CheckCircle2, AlertTriangle, Camera } from "lucide-react";
import { analyzeUploadedPhoto } from "@/lib/photoQualityCheck";
import { PhotoQualityReport } from "@/types/studio";
import { useStudioStore } from "@/store/useStudioStore";

export function UploadPhotoModal() {
  const open = useStudioStore((s) => s.uploadModalOpen);
  const setOpen = useStudioStore((s) => s.setUploadModalOpen);
  const setUploadedPhoto = useStudioStore((s) => s.setUploadedPhoto);
  const petName = useStudioStore((s) => s.petProfile.petName);
  const updatePetMeta = useStudioStore((s) => s.updatePetMeta);

  const inputRef = useRef<HTMLInputElement>(null);
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState<PhotoQualityReport | null>(null);
  const [localName, setLocalName] = useState(petName === "Barnaby" ? "" : petName);

  if (!open) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setChecking(true);
    try {
      const res = await analyzeUploadedPhoto(file);
      setReport(res);
    } finally {
      setChecking(false);
    }
  };

  const handleConfirm = async () => {
    if (!report) return;
    if (localName.trim()) {
      updatePetMeta({ petName: localName.trim() });
    }
    await setUploadedPhoto(report);
    setReport(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#272D37]/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload your pet photo"
    >
      <div className="w-full max-w-lg rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#272D37]">
              Upload Your Pup&apos;s Photo
            </h2>
            <p className="mt-1 text-sm text-[#525965]">
              See your exact dog mapped onto all 5–6 gift box items in live 3D.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setReport(null);
              setOpen(false);
            }}
            className="rounded-lg p-1.5 text-[#525965] hover:bg-[#EFECE6] hover:text-[#272D37]"
            aria-label="Close upload dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 3-Second Photo Tips */}
        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F8F7F4] p-3 text-center text-xs text-[#272D37]">
          <div className="rounded-lg bg-white p-2 font-medium shadow-2xs">
            Natural daylight
          </div>
          <div className="rounded-lg bg-white p-2 font-medium shadow-2xs">
            Front-facing eyes
          </div>
          <div className="rounded-lg bg-white p-2 font-medium shadow-2xs">
            Both ears visible
          </div>
        </div>

        {/* File Picker (No capture lock so mobile opens native Photo Library + Camera sheet) */}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        {!report ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="mt-4 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#272D37]/25 bg-[#F8F7F4] px-6 py-10 text-center transition-colors hover:border-[#DB4B3D] hover:bg-[#DB4B3D]/5"
          >
            {checking ? (
              <>
                <div className="mb-3 h-8 w-8 animate-spin rounded-full border-3 border-[#272D37]/15 border-t-[#DB4B3D]" />
                <span className="text-sm font-bold text-[#272D37]">
                  Checking lighting &amp; sharpness…
                </span>
              </>
            ) : (
              <>
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#DB4B3D]/10 text-[#DB4B3D]">
                  <Camera className="h-6 w-6" />
                </div>
                <span className="text-sm font-bold text-[#272D37]">
                  Tap to choose from camera roll or drag photo here
                </span>
                <span className="mt-1 text-xs text-[#525965]">
                  JPG, PNG, HEIC · Processed privately in your browser first
                </span>
              </>
            )}
          </button>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex items-center gap-4 rounded-xl border border-[#272D37]/12 bg-[#F8F7F4] p-3">
              <img
                src={report.normalizedDataUrl}
                alt="Uploaded pet preview"
                className="h-24 w-24 shrink-0 rounded-xl object-cover ring-1 ring-[#272D37]/10"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-sm font-bold">
                  {report.status === "pass" ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#5DA34E]" />
                      <span className="text-[#5DA34E]">Studio-Ready Photo</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-[#B87D14]" />
                      <span className="text-[#9A5B13]">Quick Lighting Tip</span>
                    </>
                  )}
                </div>
                <ul className="mt-1 space-y-0.5 text-xs text-[#525965]">
                  {report.messages.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
                <p className="mt-1 font-mono text-[11px] text-[#525965]">
                  {report.width}×{report.height}px · brightness {report.avgBrightness}/255
                </p>
              </div>
            </div>

            <div>
              <label
                htmlFor="modal-pet-name"
                className="block text-xs font-bold text-[#272D37]"
              >
                Your Pup&apos;s Name (printed inside lid &amp; on items)
              </label>
              <input
                id="modal-pet-name"
                type="text"
                maxLength={18}
                placeholder="e.g. Cooper, Bella, Luna"
                value={localName}
                onChange={(e) => setLocalName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#272D37]/20 px-3.5 py-2.5 text-sm font-semibold text-[#272D37] placeholder:font-normal placeholder:text-[#525965]/60"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setReport(null);
                  inputRef.current?.click();
                }}
                className="flex-1 rounded-xl border border-[#272D37]/20 py-3 text-sm font-bold text-[#272D37] hover:bg-[#EFECE6]"
              >
                Pick Another Photo
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#DB4B3D] py-3 text-sm font-bold text-white hover:bg-[#BF3B2E]"
              >
                <Upload className="h-4 w-4" />
                <span>
                  {report.status === "pass" ? "Preview in 3D Box" : "Use This Photo Anyway"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
