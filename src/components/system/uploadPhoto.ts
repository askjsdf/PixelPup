import { api, ApiError } from "./client";
import { checkPhotoType, inspectPhoto, photoChunk, photoLimit } from "../../lib/validatePhoto";

type SavedPhoto = { id: string; previewId: string; width: number; height: number; warning?: string };
type Progress = { uploadId: string; received: number; result?: SavedPhoto };

function source(image: string | Blob) {
  if (typeof image !== "string") return image;
  if (image.length > Math.ceil(photoLimit / 3) * 4 + 36) throw new Error("Choose a photo up to 12 MiB.");
  const prefix = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(image);
  if (!prefix) throw new Error("Choose a JPG, PNG or still WebP photo.");
  const decoded = atob(image.slice(prefix[0].length));
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return new Blob([bytes], { type: prefix[1] });
}

function base64(bytes: Uint8Array) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

// Re-selecting the same file for the same pet resumes from the server's last
// committed offset. Neither the image nor a bearer token is stored in the browser.
export async function uploadPhoto({ petId, image, consent, onProgress }: {
  petId: string;
  image: Blob | string;
  consent: boolean;
  onProgress?: (received: number, total: number) => void;
}): Promise<SavedPhoto> {
  if (!consent) throw new Error("Confirm private storage before uploading.");
  const file = source(image);
  checkPhotoType(file.type, file.size);
  const bytes = new Uint8Array(await file.arrayBuffer());
  inspectPhoto(bytes, file.type);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const digest = Array.from(hash, b => b.toString(16).padStart(2, "0")).join("");
  try {
    const initial = await api<Progress>("upload.start", { petId, digest, size: file.size, mime: file.type, consent });
    if (initial.result) return initial.result;
    const { uploadId } = initial;
    let offset = initial.received;
    onProgress?.(offset, file.size);
    while (offset < file.size) {
      const block = bytes.subarray(offset, offset + photoChunk);
      const part = await api<Progress>("upload.chunk", { uploadId, offset, chunk: base64(block) });
      if (part.result) return part.result;
      if (!Number.isSafeInteger(part.received) || part.received <= offset || part.received > file.size)
        throw new Error("Check the connection and retry with the same photo.");
      offset = part.received;
      onProgress?.(offset, file.size);
    }
    return await api<SavedPhoto>("upload.finish", { uploadId });
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) throw error;
    throw new Error("Upload interrupted. Retry with the same photo within 24 hours to resume.");
  }
}
