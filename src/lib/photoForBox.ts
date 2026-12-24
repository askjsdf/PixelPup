import type { PhotoCrop } from "../types/studio";
import { photoLimit } from "./validatePhoto";

export function photoFrame(width: number, height: number, crop: PhotoCrop) {
  const {x, y, zoom} = crop;
  if (![x, y, zoom].every(Number.isFinite) || zoom < 1 || zoom > 3 || x < 0 || x > 1 || y < 0 || y > 1)
    throw Error("Choose your crop again before saving.");
  const side = Math.min(width, height) / zoom;
  const left = Math.max(0, Math.min(width - side, x * width - side / 2));
  const top = Math.max(0, Math.min(height - side, y * height - side / 2));
  return { side, left, top };
}

// Re-apply a normalized frame to the original only after consent.
// An uncropped original is sent intact to the server for rotation and metadata removal.
export async function photoForBox(file: File, crop?: PhotoCrop): Promise<Blob> {
  if (!crop) return file;
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    const { side, left, top } = photoFrame(image.width, image.height, crop);
    canvas.width = canvas.height = Math.max(1, Math.round(side));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("This device couldn’t prepare the crop. Try a smaller photo.");
    ctx.fillStyle = "#faf8ef";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, left, top, side, side, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.96, 0.86]) {
      const result = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", quality));
      if (result && result.size <= photoLimit) return result;
    }
    throw Error("Choose a smaller crop to stay within 12 MiB.");
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}
