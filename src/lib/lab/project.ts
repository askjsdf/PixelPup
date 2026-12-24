import { facesOf, geometry, proofSVG, type Design, type Stock } from "@/server/system/commerceLayout";

// Pinned S1 fixture. Do not pull the DB-backed catalog into the browser.
// lab.test.ts checks the snapshot against the real initialCatalog on every run.
export const bandana: Stock = {
  key: "bandana", name: "Bandana", version: 1, enabled: true, faces: ["front"],
  width: 240, height: 150, dpi: 100, bleed: 3, safe: 5, factory: "A",
  weight: 36, material: "Woven fabric", qty: 1, refundWeight: 13,
};
export const [face] = facesOf([bandana]);
export const sample = {
  photo: "/gallery-art/captain-graphic-photo.webp",
  art: "/gallery-art/captain-graphic.webp",
};
export type Placement = { x: number; y: number; scale: number };
export const centered: Placement = { x: 0, y: 0, scale: 100 };
export type Project = {
  version: 1;
  target: "bandana" | null;
  source: "photo" | "art" | "local" | null;
  local: string;
  placement: Placement;
};
export const storageKey = "pixelpup.lab.bandana.v1";
export const blank: Project = { version: 1, source: null, local: "", target: null, placement: centered };

export function fit(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(value)));
}
export function clampPlacement({ x, y, scale }: Placement): Placement {
  return { x: fit(x, -12, 12), y: fit(y, -12, 12), scale: fit(scale, 100, 220) };
}

// Only our canvas JPEG or a fixed sample can ever become the SVG image URL.
export function localJPEG(url: unknown): url is string {
  return typeof url === "string" && url.length <= 2_000_000 &&
    /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(url);
}
export function restoreProject(json: string | null): Project {
  if (!json) return blank;
  try {
    const p = JSON.parse(json);
    if (p?.version !== 1 || !p.placement) return blank;
    const { x, y, scale } = p.placement;
    if (![x, y, scale].every(Number.isFinite)) return blank;
    const local = localJPEG(p.local) ? p.local : "";
    const source = p.source === "photo" || p.source === "art" || (local && p.source === "local") ? p.source : null;
    return {
      version: 1, target: p.target === "bandana" ? "bandana" : null,
      source, local, placement: clampPlacement({ x, y, scale }),
    };
  } catch {
    return blank;
  }
}
export function picture(p: Project) {
  if (p.source === "local") return localJPEG(p.local) ? p.local : "";
  return p.source === "photo" || p.source === "art" ? sample[p.source] : "";
}
export function suggest(p: Project) {
  if (!p.source) return { action: "create", text: "Start with a photo or try Captain’s sample. A clear shot of the face works best." };
  const what = p.source === "art" ? "Captain’s drawing" : p.source === "photo" ? "Captain’s photo" : "Your photo";
  return {
    action: "reuse",
    text: p.target ? what + " fits the bandana. Zoom in to frame the eyes and nose."
      : what + " is ready. Try it on a bandana without creating a new image.",
  };
}

// Empty tier is intentional. A single-item preview is never a checkout draft.
export function design(p: Project): Design {
  return {
    tier: "", pet: "lab-pup", main: p.source ? "lab-" + p.source : "", color: "", note: "", items: {},
    faces: { [face.key]: { ...p.placement, background: "#ffe0d3" } },
  };
}
export function bandanaSVG(p: Project) {
  return proofSVG(face, design(p), "", picture(p));
}
export const frame = geometry(face, design(blank));
