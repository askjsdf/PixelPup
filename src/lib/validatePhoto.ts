// Match browser previews and server imports before a canvas can hide an animated source.
export const photoLimit = 12 * 1024 * 1024;
export const photoChunk = 216 * 1024; // base64 + metadata stays below the JSON API's 320,000 byte cap.
export const photoTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = typeof photoTypes[number];
export const photoAdvice = (width: number, height: number) =>
  Math.min(width, height) < 480 ? "A larger photo will keep more detail. You can keep this one for now." : undefined;

const unreadable = "We couldn't read the whole photo. Export a fresh JPG, PNG or still WebP.";
const animated = "Choose a still photo. Save a single frame as a JPG or PNG first.";

export function checkPhotoType(type: string, size: number): asserts type is PhotoType {
  if (!photoTypes.includes(type as PhotoType)) throw new Error("Choose a JPG, PNG or still WebP photo.");
  if (size > photoLimit) throw new Error("Choose a photo up to 12 MiB.");
  if (!Number.isInteger(size) || size < 12) throw new Error(unreadable);
}

function checkDimensions(width: number, height: number) {
  if (!width || !height) throw new Error(unreadable);
  if (width * height > 36_000_000) throw new Error("Try a photo up to 36 megapixels.");
}

// Validate PNG chunk checksums here because some decoders ignore broken metadata.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

export function inspectPhoto(bytes: Uint8Array, mime: string) {
  checkPhotoType(mime, bytes.length);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  const size = bytes.length;
  if (mime === "image/jpeg") {
    if (view.getUint16(0) !== 0xffd8 || view.getUint16(size - 2) !== 0xffd9) throw new Error(unreadable);
    // Walk JPEG headers up to the first scan. EXIF orientation can swap width and height.
    for (let i = 2; i + 4 < size; ) {
      if (bytes[i++] !== 0xff) throw new Error(unreadable);
      while (bytes[i] === 0xff) i++;
      if (i + 3 > size) throw new Error(unreadable);
      const marker = bytes[i++];
      const len = view.getUint16(i);
      if (len < 2 || i + len > size || marker === 0xda) throw new Error(unreadable);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (len < 8) throw new Error(unreadable);
        checkDimensions(view.getUint16(i + 5), view.getUint16(i + 3));
        return;
      }
      i += len;
    }
    throw new Error(unreadable);
  }
  if (mime === "image/png") {
    if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) throw new Error(unreadable);
    let data = false;
    for (let i = 8; i + 12 <= size; ) {
      const len = view.getUint32(i), kind = tag(i + 4), end = i + 8 + len;
      if (end + 4 > size) throw new Error(unreadable);
      if (kind === "acTL" || kind === "fcTL" || kind === "fdAT") throw new Error(animated);
      let crc = 0xffffffff;
      for (let j = i + 4; j < end; j++) crc = crcTable[(crc ^ bytes[j]) & 255] ^ (crc >>> 8);
      if ((~crc >>> 0) !== view.getUint32(end)) throw new Error(unreadable);
      if (i === 8) {
        if (kind !== "IHDR" || len !== 13) throw new Error(unreadable);
        checkDimensions(view.getUint32(i + 8), view.getUint32(i + 12));
      }
      if (kind === "IDAT") data = true;
      i = end + 4;
      if (kind === "IEND" && !len && data && i === size) return;
    }
    throw new Error(unreadable);
  }
  if (tag(0) !== "RIFF" || view.getUint32(4, true) + 8 !== size || tag(8) !== "WEBP")
    throw new Error(unreadable);
  let frame = false;
  for (let i = 12; i < size; ) {
    if (i + 8 > size) throw new Error(unreadable);
    const kind = tag(i), len = view.getUint32(i + 4, true), end = i + 8 + len + (len & 1);
    if (end > size) throw new Error(unreadable);
    if (kind === "ANMF" || kind === "ANIM" || (kind === "VP8X" && (bytes[i + 8] & 2)))
      throw new Error(animated);
    if (kind === "VP8 " || kind === "VP8L") {
      if (frame) throw new Error(animated);
      frame = true;
      if (kind === "VP8 ") {
        if (len < 10) throw new Error(unreadable);
        checkDimensions(view.getUint16(i + 14, true) & 16383, view.getUint16(i + 16, true) & 16383);
      } else {
        if (len < 5) throw new Error(unreadable);
        const dims = view.getUint32(i + 9, true);
        checkDimensions(1 + (dims & 16383), 1 + ((dims >>> 14) & 16383));
      }
    }
    i = end;
  }
  if (!frame) throw new Error(unreadable);
}

export async function validatePhoto(file: Blob) {
  checkPhotoType(file.type, file.size);
  inspectPhoto(new Uint8Array(await file.arrayBuffer()), file.type);
  const photo = await createImageBitmap(file).catch(() => null);
  if (!photo) throw new Error(unreadable);
  try {
    const { width, height } = photo;
    checkDimensions(width, height);
    return { width, height, warning: photoAdvice(width, height) };
  } finally {
    photo.close();
  }
}
