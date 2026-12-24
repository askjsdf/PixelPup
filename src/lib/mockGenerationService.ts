import {
  DesignAsset,
  PetProfile,
  StyleRecipe,
  StyleSlug,
} from "@/types/studio";
import { BREED_PRESETS, INITIAL_STYLE_RECIPES } from "./brandData";
import { printPalette } from "./studioPrint";
import { renderStylizedArtwork } from "./clientStylizer";

export interface GenerationProgress {
  stepIndex: number;
  totalSteps: number;
  message: string;
}

export interface IGenerationService {
  readonly mode: "mock" | "live";
  getActiveStyles(): Promise<StyleRecipe[]>;
  generateDesign(
    profile: PetProfile,
    styleSlug: StyleSlug,
    paletteId: string,
    onProgress?: (p: GenerationProgress) => void
  ): Promise<DesignAsset>;
}

// Local photo rendering keeps images on the visitor’s device.
export class MockGenerationService implements IGenerationService {
  readonly mode = "mock" as const;

  async getActiveStyles(): Promise<StyleRecipe[]> {
    return INITIAL_STYLE_RECIPES.filter((s) => s.isActive).sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
  }

  async generateDesign(
    profile: PetProfile,
    styleSlug: StyleSlug,
    paletteId: string,
    onProgress?: (p: GenerationProgress) => void
  ): Promise<DesignAsset> {
    const breed = BREED_PRESETS[profile.breedId] ?? BREED_PRESETS.dachshund;
    const palette = printPalette(paletteId);

    onProgress?.({ stepIndex: 1, totalSteps: 1, message: "Updating your gifts…" });

    const { transparentArtworkUrl, posterPreviewUrl, tryOnPreviewUrl, toteLayout } =
      await renderStylizedArtwork({
        lookId: profile.isDemoPet ? profile.lookId : undefined,
        breedId: profile.breedId,
        styleSlug,
        palette,
        uploadedImageUrl: profile.uploadedImageUrl,
        petName: profile.petName.trim() || "My Pup",
        estYear: profile.estYear || breed.demoEstYear,
      });

    return {
      designId: `dsn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      styleSlug,
      paletteId: palette.id,
      transparentArtworkUrl,
      toteLayout,
      posterPreviewUrl,
      tryOnPreviewUrl,
      isWatermarked: false,
      generatedAt: new Date().toISOString(),
      providerMode: "mock",
    };
  }
}

let cachedService: IGenerationService | null = null;

export function getGenerationService(): IGenerationService {
  if (!cachedService) {
    // Tomorrow: if (process.env.NEXT_PUBLIC_AI_MODE === "live") cachedService = new LiveAIGenerationService();
    cachedService = new MockGenerationService();
  }
  return cachedService;
}
