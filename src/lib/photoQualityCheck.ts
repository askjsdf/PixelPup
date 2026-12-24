import { PhotoQualityReport } from "@/types/studio";

// <50ms pure client-side photo pre-check (EXIF safe + max 1200px downscale to prevent iOS WebGL crashes)
export async function analyzeUploadedPhoto(file: File): Promise<PhotoQualityReport> {
  const bitmap = await createImageBitmap(file);
  const origW = bitmap.width;
  const origH = bitmap.height;
  const aspectRatio = Number((Math.max(origW, origH) / Math.max(1, Math.min(origW, origH))).toFixed(2));

  // Normalize image to max 1024px square-friendly canvas for fast rendering & low VRAM
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const outW = Math.max(1, Math.round(origW * scale));
  const outH = Math.max(1, Math.round(origH * scale));

  const normCanvas = document.createElement("canvas");
  normCanvas.width = outW;
  normCanvas.height = outH;
  const normCtx = normCanvas.getContext("2d");
  if (normCtx) {
    normCtx.fillStyle = "#faf8ef";
    normCtx.fillRect(0, 0, outW, outH);
    normCtx.drawImage(bitmap, 0, 0, outW, outH);
  }
  const normalizedDataUrl = normCanvas.toDataURL("image/jpeg", 0.9);

  // 160x160 center-weighted brightness & contrast sample
  const sampleSize = 160;
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const sCtx = sampleCanvas.getContext("2d");

  let avgBrightness = 128;
  if (sCtx) {
    sCtx.drawImage(bitmap, 0, 0, sampleSize, sampleSize);
    const data = sCtx.getImageData(24, 24, 112, 112).data;
    let sum = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    avgBrightness = Math.round(sum / Math.max(1, pixels));
  }

  bitmap.close();
  normCanvas.width = 0;
  normCanvas.height = 0;
  sampleCanvas.width = 0;
  sampleCanvas.height = 0;

  const messages: string[] = [];
  if (Math.min(origW, origH) < 480) {
    messages.push("This photo is small. Try a larger one to bring out the whiskers.");
  }
  if (avgBrightness < 45) {
    messages.push("If the eyes are hard to see, try a brighter photo taken near a window.");
  } else if (avgBrightness > 235) {
    messages.push("If the fur looks washed out, try a photo taken in softer light.");
  }
  if (aspectRatio > 2.5) {
    messages.push("This photo is long and narrow. Use Crop to keep both ears and the nose in view.");
  }

  return {
    status: messages.length === 0 ? "pass" : "warn",
    width: origW,
    height: origH,
    avgBrightness,
    aspectRatio,
    messages:
      messages.length === 0
        ? ["Your photo is ready to preview."]
        : messages,
    normalizedDataUrl,
  };
}
