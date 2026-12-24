import { localJPEG } from "./project";
import { checkPhotoType, inspectPhoto } from "../validatePhoto";

export function checkPhoto(mime: string, size: number, bytes: Uint8Array) {
  checkPhotoType(mime, size);
  const starts = (...signature: number[]) => signature.every((n, i) => bytes[i] === n);
  const valid =
    (mime === "image/jpeg" && starts(255, 216, 255)) ||
    (mime === "image/png" && starts(137, 80, 78, 71, 13, 10, 26, 10)) ||
    (mime === "image/webp" && starts(82, 73, 70, 70) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP");
  if (!valid) throw new Error("Choose a JPG, PNG or still WebP up to 12 MiB.");
}

export async function readPhoto(file: File) {
  checkPhotoType(file.type, file.size);
  inspectPhoto(new Uint8Array(await file.arrayBuffer()), file.type);
  const photo = await createImageBitmap(file).catch(() => null);
  if (!photo) throw new Error("I couldn’t open that photo. Try another one.");
  try {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1024 / Math.max(photo.width, photo.height));
    canvas.width = Math.max(1, Math.round(photo.width * ratio));
    canvas.height = Math.max(1, Math.round(photo.height * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Photo previews aren’t available in this browser.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", 0.88);
    if (!localJPEG(url)) throw new Error("Try a smaller photo.");
    return url;
  } finally {
    photo.close();
  }
}
