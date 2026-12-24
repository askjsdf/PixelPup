import type { LookId } from "@/lib/looks";

export type StyleSlug = "storybook-gouache" | "modern-editorial" | "varsity-vintage";

export type BreedId =
  | "dachshund"
  | "border-collie"
  | "goldendoodle"
  | "corgi"
  | "westie"
  | "other";

export type BoxTierId = "core" | "memorial" | "deluxe";

export type BoxColorId = "slate" | "coral" | "oat" | "blush";

export type UnboxingPhase = "closed" | "opening" | "spread" | "inspecting";

export type GiftItemId =
  | "pillow"
  | "tote"
  | "bandana"
  | "suncatcher"
  | "keychain"
  | "card"
  | "blanket";

export interface StyleRecipe {
  id: string;
  slug: StyleSlug;
  name: string;
  tagline: string;
  description: string;
  bestFor: string;
  badge?: string;
  isActive: boolean;
  requiresEmailUnlock: boolean;
  sortOrder: number;
  modelProvider: "nano-banana-3" | "flux-kontext-pro" | "seedream-4.5";
  promptTemplate: string;
  svgFrameType: "gouache-cloud" | "editorial-arch" | "varsity-crest";
  defaultPaletteId: string;
  sublimationContrastBoost: number;
}

export interface PaletteOption {
  id: string;
  name: string;
  bgHex: string;
  accentHex: string;
  textHex: string;
  safeForWhiteDogs: boolean;
}

export interface BreedTraitOption {
  id: string;
  label: string;
  loadingPhrase: string;
  promptSnippet: string;
}

export interface BreedPreset {
  id: BreedId;
  name: string;
  demoDogName: string;
  demoEstYear: string;
  insideJokeTag: string;
  headlineHook: string;
  lidMessage: string;
  defaultCardMessage: string;
  defaultPaletteId: string;
  defaultTraits: string[];
  traits: BreedTraitOption[];
  photoRefUrl: string;
  featuredInHero: boolean;
}

export interface PhotoQualityReport {
  status: "pass" | "warn";
  width: number;
  height: number;
  avgBrightness: number;
  aspectRatio: number;
  messages: string[];
  normalizedDataUrl: string;
}

export type PhotoCrop = { x: number; y: number; zoom: number };

export interface PetProfile {
  // Remember which sample to restore when resetting a local upload.
  lookId?: LookId;
  isDemoPet: boolean;
  demoBreedId: BreedId;
  breedId: BreedId;
  petName: string;
  estYear: string;
  mustKeepTraits: string[];
  uploadedImageUrl: string | null;
  crop?: PhotoCrop;
  qualityReport: PhotoQualityReport | null;
  customCardMessage: string;
  secondPetName: string;
}

export interface DesignAsset {
  designId: string;
  toteLayout?: { left: number; top: number; size: number; nameY: number };
  styleSlug: StyleSlug;
  paletteId: string;
  transparentArtworkUrl: string;
  posterPreviewUrl: string;
  tryOnPreviewUrl: string;
  isWatermarked: boolean;
  generatedAt: string;
  providerMode: "mock" | "live";
}

export interface AddonSelection {
  secondPet: boolean;
  extraStickers: boolean;
  priorityCrafting: boolean;
}

export interface PricingBreakdown {
  tierId: BoxTierId;
  tierName: string;
  basePriceUsd: number;
  addonsUsd: number;
  preDiscountSubtotalUsd: number;
  promoCode: string | null;
  promoDiscountUsd: number;
  shippingUsd: number;
  freeShippingUnlocked: boolean;
  amountToFreeShippingUsd: number;
  dutiesUsd: number;
  totalUsd: number;
  estimatedWeightKg: number;
  boxDimensionsCm: string;
  estimatedUnitCostUsd: number;
  estimatedGrossProfitUsd: number;
  estimatedGrossMarginPct: number;
}

export interface OrderSnapshot {
  orderNumber: string;
  createdAt: string;
  providerMode: "mock" | "live";
  designProofHash: string;
  customerEmail: string;
  shippingAddress: {
    fullName: string;
    street: string;
    city: string;
    state: string;
    zip: string;
    country: "US";
  };
  paymentRouting: {
    method: "pingpong_card" | "apple_pay" | "paypal";
    paypalDailyCapGuardActive: boolean;
    customsInvoiceRule: "19 U.S.C. § 1401a Separated Shipping";
  };
  antiChargebackProof: {
    spellCheckConfirmed: string;
    termsAcceptedAt: string;
    freeEditWindowEndsAt: string;
    ddpDeliveryPromise: string;
  };
  petProfile: {
    petName: string;
    estYear: string;
    breedId: BreedId;
    mustKeepTraits: string[];
    customCardMessage: string;
    isDemoPet: boolean;
  };
  boxConfig: {
    tier: BoxTierId;
    boxColor: BoxColorId;
    styleSlug: StyleSlug;
    paletteId: string;
    addons: AddonSelection;
    includedItems: GiftItemId[];
  };
  pricing: PricingBreakdown;
  factoryProductionManifest: {
    mainFactoryGuangdongSublimation: {
      factoryType: string;
      colorProfile: "sRGB IEC61966-2.1 (Plush Gamma +10%)";
      urnLawLabelRequired: boolean;
      files: Array<{ sku: string; filename: string; dpi: number; bleedMm: number }>;
    };
    auxFactoryShenzhenUV: {
      factoryType: string;
      files: Array<{ sku: string; filename: string; dpi: number; notes: string }>;
    };
    shenzhen3PLKittingHub: {
      boxDimensionsCm: string;
      targetWeightKg: number;
      qrAntiMixupCode: string;
      ddpCarrier: "YunExpress /8000 US DDP";
      checklistZh: string[];
    };
  };
}

export interface FunnelEvent {
  id: string;
  name:
    | "hero_cta_clicked"
    | "demo_dog_selected"
    | "photo_uploaded"
    | "traits_updated"
    | "design_generated"
    | "box_3d_opened"
    | "item_3d_inspected"
    | "tier_switched"
    | "email_captured"
    | "try_on_opened"
    | "design_locked"
    | "demo_order_placed";
  timestamp: string;
  payload: Record<string, string | number | boolean>;
}
