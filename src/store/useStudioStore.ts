"use client";

import { create } from "zustand";
import {
  AddonSelection,
  BoxColorId,
  BoxTierId,
  BreedId,
  DesignAsset,
  GiftItemId,
  OrderSnapshot,
  PetProfile,
  PhotoCrop,
  PhotoQualityReport,
  StyleRecipe,
  StyleSlug,
  UnboxingPhase,
} from "@/types/studio";
import {
  BREED_PRESETS,
  INITIAL_STYLE_RECIPES,
  TIER_SPECS,
} from "@/lib/brandData";
import { getGenerationService } from "@/lib/mockGenerationService";
import { analytics } from "@/lib/analytics";
import { looks, type Finish, type LookId } from "@/lib/looks";
import { printRecipes } from "@/lib/studioPrint";

interface StudioState {
  // Style Registry (tomorrow fetched from /admin Supabase!)
  styles: StyleRecipe[];
  activeStyleSlug: StyleSlug;
  activePaletteId: string;

  // Pet Profile
  petProfile: PetProfile;

  // Generated Design Asset
  currentAsset: DesignAsset | null;
  isGenerating: boolean;
  generationProgressText: string;

  // Box & Pricing Configuration
  tierId: BoxTierId;
  boxColor: BoxColorId;
  hasChosenColor: boolean;
  addons: AddonSelection;
  promoCode: string | null;
  pricingRegime: "launch_standard" | "q4_cbp_shield";

  // 3D Unboxing Choreography State
  unboxingPhase: UnboxingPhase;
  inspectedItem: GiftItemId | null;
  cardFlipped: boolean;
  hasInteractedWith3D: boolean;
  tierChangeToast: string | null;

  // Lead Gate & Modals
  capturedEmail: string | null;
  unlockedAllStyles: boolean;
  leadGateOpen: boolean;
  leadGateTriggerReason: "style" | "wallpaper" | "tryon";
  pendingStyleAfterUnlock: StyleSlug | null;
  uploadModalOpen: boolean;
  tryOnModalOpen: boolean;
  lockModalOpen: boolean;
  checkoutModalOpen: boolean;
  completedOrder: OrderSnapshot | null;

  // Actions
  initDemoDog: (breedId: BreedId, autoOpenBox?: boolean) => Promise<void>;
  choosePrint: (lookId?: LookId, finish?: Finish, restoreSample?: boolean) => Promise<void>;
  setUploadedPhoto: (report: PhotoQualityReport, name?: string) => Promise<void>;
  applyPhotoCrop: (image: string, crop: PhotoCrop) => Promise<void>;
  updatePetMeta: (patch: Partial<Pick<PetProfile, "petName" | "estYear" | "breedId" | "customCardMessage" | "secondPetName">>) => void;
  toggleTrait: (traitId: string) => void;
  selectStyle: (slug: StyleSlug) => Promise<void>;
  selectPalette: (paletteId: string) => Promise<void>;
  regenerateDesign: () => Promise<void>;

  setTier: (tier: BoxTierId) => void;
  setBoxColor: (color: BoxColorId) => void;
  toggleAddon: (key: keyof AddonSelection) => void;
  setPromoCode: (code: string | null) => void;
  setPricingRegime: (regime: "launch_standard" | "q4_cbp_shield") => void;

  openBox3D: () => void;
  closeBox3D: () => void;
  inspectItem: (item: GiftItemId | null) => void;
  toggleCardFlip: () => void;
  mark3DInteracted: () => void;

  openLeadGate: (reason: "style" | "wallpaper" | "tryon", pendingStyle?: StyleSlug | null) => void;
  closeLeadGate: () => void;
  submitLeadEmail: (email: string) => Promise<void>;
  setUploadModalOpen: (v: boolean) => void;
  setTryOnModalOpen: (v: boolean) => void;
  setLockModalOpen: (v: boolean) => void;
  setCheckoutModalOpen: (v: boolean) => void;
  setCompletedOrder: (order: OrderSnapshot | null) => void;
}

const defaultBreed = BREED_PRESETS["border-collie"];
let previewRequest = 0;

export const useStudioStore = create<StudioState>((set, get) => ({
  styles: INITIAL_STYLE_RECIPES,
  activeStyleSlug: "modern-editorial",
  activePaletteId: defaultBreed.defaultPaletteId,

  petProfile: {
    isDemoPet: true,
    demoBreedId: defaultBreed.id,
    breedId: defaultBreed.id,
    petName: defaultBreed.demoDogName,
    estYear: defaultBreed.demoEstYear,
    mustKeepTraits: [...defaultBreed.defaultTraits],
    uploadedImageUrl: null,
    qualityReport: null,
    customCardMessage: defaultBreed.defaultCardMessage,
    secondPetName: "",
  },

  currentAsset: null,
  isGenerating: false,
  generationProgressText: "",

  tierId: "core",
  boxColor: "coral",
  hasChosenColor: false,
  addons: {
    secondPet: false,
    extraStickers: false,
    priorityCrafting: false,
  },
  promoCode: null,
  pricingRegime: "launch_standard",

  unboxingPhase: "closed",
  inspectedItem: null,
  cardFlipped: false,
  hasInteractedWith3D: false,
  tierChangeToast: null,

  capturedEmail: null,
  unlockedAllStyles: true,
  leadGateOpen: false,
  leadGateTriggerReason: "style",
  pendingStyleAfterUnlock: null,
  uploadModalOpen: false,
  tryOnModalOpen: false,
  lockModalOpen: false,
  checkoutModalOpen: false,
  completedOrder: null,

  initDemoDog: async (breedId, autoOpenBox = true) => {
    const preset = BREED_PRESETS[breedId] ?? BREED_PRESETS.dachshund;
    analytics.track("demo_dog_selected", { breedId, dogName: preset.demoDogName });
    set({
      activePaletteId: preset.defaultPaletteId,
      activeStyleSlug: "modern-editorial",
      currentAsset: null,
      petProfile: {
        isDemoPet: true,
        demoBreedId: breedId,
        breedId,
        petName: preset.demoDogName,
        estYear: preset.demoEstYear,
        mustKeepTraits: [...preset.defaultTraits],
        uploadedImageUrl: null,
        qualityReport: null,
        customCardMessage: preset.defaultCardMessage,
        secondPetName: "",
      },
      inspectedItem: null,
      cardFlipped: false,
      unboxingPhase: autoOpenBox ? "spread" : "closed",
    });
    await get().regenerateDesign();
  },

  choosePrint: async (lookId, finish, restoreSample = false) => {
    const { petProfile, unboxingPhase, inspectedItem, cardFlipped } = get();
    const look = looks.find(entry => entry.id === lookId);
    // Visitors can return to their photo even when they started with a gallery example.
    const print = finish ?? (petProfile.isDemoPet || restoreSample ? look?.style : undefined);
    const changeSample = restoreSample || (petProfile.isDemoPet && petProfile.lookId !== lookId);
    const breedId = look ? "other" : defaultBreed.id;
    const resetScene = changeSample || unboxingPhase === "closed" || cardFlipped;
    set({
      activeStyleSlug: print ? printRecipes[print] : "modern-editorial",
      activePaletteId: print ?? defaultBreed.defaultPaletteId,
      currentAsset: changeSample ? null : get().currentAsset,
      petProfile: changeSample ? {
        ...petProfile, lookId, breedId, demoBreedId: breedId, isDemoPet: true,
        petName: look?.name ?? defaultBreed.demoDogName,
        estYear: look ? "2026" : defaultBreed.demoEstYear,
        uploadedImageUrl: null, qualityReport: null, crop: undefined, mustKeepTraits: [],
        customCardMessage: restoreSample ? defaultBreed.defaultCardMessage : petProfile.customCardMessage,
      } : { ...petProfile, lookId },
      unboxingPhase: resetScene ? "spread" : unboxingPhase,
      inspectedItem: resetScene ? null : inspectedItem, cardFlipped: false,
    });
    await get().regenerateDesign();
  },

  setUploadedPhoto: async (report, name) => {
    const prev = get().petProfile;
    analytics.track("photo_uploaded", {
      status: report.status,
      width: report.width,
      height: report.height,
    });
    set({
      currentAsset: null,
      petProfile: {
        ...prev,
        isDemoPet: false,
        uploadedImageUrl: report.normalizedDataUrl,
        crop: undefined,
        qualityReport: report,
        petName: name?.trim() || (prev.isDemoPet ? "My Pup" : prev.petName),
        breedId: "other",
        demoBreedId: "other",
        mustKeepTraits: [],
        estYear: prev.isDemoPet ? String(new Date().getFullYear()) : prev.estYear,
      },
      uploadModalOpen: false,
      unboxingPhase: "spread",
      inspectedItem: null,
      cardFlipped: false,
    });
    await get().regenerateDesign();
  },

  applyPhotoCrop: async (image, crop) => {
    const { petProfile } = get();
    if (petProfile.isDemoPet) return;
    set({
      currentAsset: null,
      petProfile: { ...petProfile, uploadedImageUrl: image, crop },
      unboxingPhase: "spread", inspectedItem: null, cardFlipped: false,
    });
    await get().regenerateDesign();
  },

  updatePetMeta: (patch) => {
    const prev = get().petProfile;
    const next: PetProfile = { ...prev, ...patch };
    if (patch.breedId && patch.breedId !== prev.breedId) {
      const preset = BREED_PRESETS[patch.breedId];
      next.mustKeepTraits = [...preset.defaultTraits];
      if (prev.isDemoPet) {
        next.petName = preset.demoDogName;
        next.estYear = preset.demoEstYear;
        next.customCardMessage = preset.defaultCardMessage;
      }
      set({ petProfile: next, activePaletteId: preset.defaultPaletteId });
      void get().regenerateDesign();
      return;
    }
    set({ petProfile: next });
  },

  toggleTrait: (traitId) => {
    const prev = get().petProfile;
    const exists = prev.mustKeepTraits.includes(traitId);
    const mustKeepTraits = exists
      ? prev.mustKeepTraits.filter((t) => t !== traitId)
      : [...prev.mustKeepTraits, traitId];
    analytics.track("traits_updated", { traitId, enabled: !exists });
    set({ petProfile: { ...prev, mustKeepTraits } });
  },

  selectStyle: async (slug) => {
    const style = get().styles.find((s) => s.slug === slug);
    if (!style) return;
    if (style.requiresEmailUnlock && !get().unlockedAllStyles) {
      get().openLeadGate("style", slug);
      return;
    }
    set({ activeStyleSlug: slug });
    await get().regenerateDesign();
  },

  selectPalette: async (paletteId) => {
    set({ activePaletteId: paletteId });
    await get().regenerateDesign();
  },

  regenerateDesign: async () => {
    const { petProfile, activeStyleSlug, activePaletteId } = get();
    const request = ++previewRequest;
    set({ isGenerating: true, generationProgressText: "Preparing your preview…" });
    try {
      const svc = getGenerationService();
      const asset = await svc.generateDesign(
        petProfile,
        activeStyleSlug,
        activePaletteId,
        (p) => { if (request === previewRequest) set({ generationProgressText: p.message }); }
      );
      if (request !== previewRequest) return;
      analytics.track("design_generated", {
        styleSlug: activeStyleSlug,
        breedId: petProfile.breedId,
        isDemo: petProfile.isDemoPet,
        mode: asset.providerMode,
      });
      set({
        currentAsset: asset,
        isGenerating: false,
        generationProgressText: "",
      });
    } catch {
      if (request === previewRequest) set({ currentAsset: null, isGenerating: false, generationProgressText: petProfile.isDemoPet
        ? "We couldn’t load this portrait. Try another style or dog."
        : "We couldn’t preview this photo. Try another photo." });
    }
  },

  setTier: (tier) => {
    const prev = get().tierId;
    if (prev === tier) return;
    analytics.track("tier_switched", { from: prev, to: tier });
    const spec = TIER_SPECS[tier];
    const currentInspected = get().inspectedItem;
    const nextInspected =
      currentInspected && spec.itemIds.includes(currentInspected)
        ? currentInspected
        : null;

    set({
      tierId: tier,
      boxColor: get().hasChosenColor ? get().boxColor : (tier === "memorial" ? "blush" : "coral"),
      inspectedItem: nextInspected,
      unboxingPhase: nextInspected ? "inspecting" : "spread",
      cardFlipped: nextInspected === "card" && get().cardFlipped,
    });
  },

  setBoxColor: (boxColor) => set({ boxColor, hasChosenColor: true }),

  toggleAddon: (key) => {
    const prev = get().addons;
    set({ addons: { ...prev, [key]: !prev[key] } });
  },

  setPromoCode: (promoCode) => set({ promoCode }),
  setPricingRegime: (pricingRegime) => set({ pricingRegime }),

  openBox3D: () => {
    analytics.track("box_3d_opened", { tier: get().tierId });
    set({ unboxingPhase: "spread", inspectedItem: null, hasInteractedWith3D: true });
  },

  closeBox3D: () => {
    set({ unboxingPhase: "closed", inspectedItem: null, cardFlipped: false });
  },

  inspectItem: (item) => {
    if (item) {
      analytics.track("item_3d_inspected", { itemId: item, tier: get().tierId });
      set({
        unboxingPhase: "inspecting",
        inspectedItem: item,
        cardFlipped: false,
        hasInteractedWith3D: true,
      });
    } else {
      set({
        unboxingPhase: "spread",
        inspectedItem: null,
        cardFlipped: false,
      });
    }
  },

  toggleCardFlip: () => set({ cardFlipped: !get().cardFlipped }),
  mark3DInteracted: () => {
    if (!get().hasInteractedWith3D) set({ hasInteractedWith3D: true });
  },

  openLeadGate: (reason, pendingStyle = null) =>
    set({
      leadGateOpen: true,
      leadGateTriggerReason: reason,
      pendingStyleAfterUnlock: pendingStyle,
    }),

  closeLeadGate: () =>
    set({ leadGateOpen: false, pendingStyleAfterUnlock: null }),

  submitLeadEmail: async (email) => {
    const pending = get().pendingStyleAfterUnlock;
    const reason = get().leadGateTriggerReason;
    analytics.track("email_captured", { reason });
    set({
      capturedEmail: email,
      unlockedAllStyles: true,
      leadGateOpen: false,
      promoCode: "WELCOME10",
      pendingStyleAfterUnlock: null,
    });
    if (pending) {
      set({ activeStyleSlug: pending });
      await get().regenerateDesign();
    } else if (reason === "tryon") {
      set({ tryOnModalOpen: true });
    }
  },

  setUploadModalOpen: (uploadModalOpen) => set({ uploadModalOpen }),
  setTryOnModalOpen: (tryOnModalOpen) => {
    if (tryOnModalOpen) analytics.track("try_on_opened", { breed: get().petProfile.breedId });
    set({ tryOnModalOpen });
  },
  setLockModalOpen: (lockModalOpen) => set({ lockModalOpen }),
  setCheckoutModalOpen: (checkoutModalOpen) => set({ checkoutModalOpen }),
  setCompletedOrder: (completedOrder) => set({ completedOrder }),
}));
