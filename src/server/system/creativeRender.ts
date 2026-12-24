import sharp, { type Sharp, type OverlayOptions } from "sharp";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";

export const formats = {
  portrait: ["avatar", "lockscreen", "star-card"],
  stickers: [
    ...Array.from({ length: 6 }, (_, i) => ["sticker-" + (i + 1), "clean-" + (i + 1)]).flat(),
    "overview",
  ],
};

export type Recipe = keyof typeof formats;
export const colors = {
  pop: ["#a52416", "#ffe8cb", "#ff7659"],
  graphic: ["#1734a5", "#e7ecff", "#7fb4ff"],
  wash: ["#235a6e", "#dcf3ff", "#e697b7"],
  club: ["#104833", "#fcf0cb", "#b5de22"],
} as const;
export type Style = keyof typeof colors;
export interface Brief {
  kind: Recipe;
  style: Style;
  name: string;
  title: string;
  marks?: { x: number; y: number; type: string; asset: string }[];
  lines: string[];
  traits: string;
  story: string;
  pack: "fetch" | "office";
}
export const checksum = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const svg = (width: number, height: number, content: string) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`,
  );
const stamp = (x: number, y: number, r: number, ink: string) =>
  `<path d="M0 -59 L10 -14 L39 -34 L19 -6 L56 3 L15 10 L32 38 L4 18 L-10 58 L-15 14 L-51 29 L-23 4 L-57 -15 L-17 -13 L-24 -41 L-6 -19 Z" transform="translate(${x} ${y}) scale(${r / 55})" fill="${ink}"/>`;
const label = (s: string, x: number, y: number, pixels: number, ink: string, max: number, extra = "") => {
  const units = Array.from(s).reduce(
    (a, b) => a + (/[A-Z]/.test(b) ? 0.85 : /[a-z0-9]/.test(b) ? 0.68 : 1.1),
    0,
  );
  return `<text x="${x}" y="${y}" text-anchor="middle" font-size="${Math.floor(Math.min(pixels, max / Math.max(1, units)))}" font-family="DejaVu Sans,Helvetica,Arial,sans-serif" font-weight="bold" fill="${ink}" ${extra}>${esc(s)}</text>`;
};
const blank = (width: number, height: number, background = "#00000000") =>
  sharp({ create: { width, height, channels: 4, background } });
const snap = (input: Buffer) => sharp(input, { limitInputPixels: 42_000_000, failOn: "error" });
const base = (input: Buffer, size: number) =>
  snap(input).resize(size, size, { fit: "contain", background: "#00000000" }).png().toBuffer();
const combined = (input: Sharp, layers: OverlayOptions[]) =>
  input.composite(layers).png({ compressionLevel: 6 }).toBuffer();

// A local edition is a photographic cut-out. Never advertise it as a model-generated likeness.
export async function photoMaster(source: Buffer) {
  const meta = await snap(source).metadata();
  const n = Math.min(2200, Math.min(meta.width!, meta.height!));
  const shape = svg(n, n, `<circle cx="${n / 2}" cy="${n / 2}" r="${n * 0.49}" fill="white"/>`);
  return combined(snap(source).resize(n, n, { fit: "cover" }).ensureAlpha(), [
    { input: shape, blend: "dest-in" },
  ]);
}

function surface(w: number, h: number, style: Style) {
  const [ink, paper, accent] = colors[style];
  const pattern =
    style === "pop"
      ? `<path d="M0 0H68V68H0ZM68 68H136V136H68Z" fill="${accent}"/>`
      : style === "wash"
        ? Array.from(
            { length: 5 },
            (_, i) =>
              `<ellipse transform="rotate(${i * 72} 68 68)" cx="68" cy="43" rx="15" ry="22" fill="${accent}"/>`,
          ).join("") + `<circle cx="68" cy="68" r="11" fill="${ink}"/>`
        : style === "club"
          ? `<path d="M0 20H136M0 28H136M0 36H136" stroke="${ink}" stroke-width="3"/>`
          : `<circle cx="25" cy="25" r="6" fill="${ink}"/>${stamp(95, 95, 26, ink)}`;
  return svg(
    w,
    h,
    `<defs><pattern id="p" width="136" height="136" patternUnits="userSpaceOnUse">${pattern}</pattern></defs><rect width="100%" height="100%" fill="${paper}"/><rect width="100%" height="100%" opacity=".28" fill="url(#p)"/>`,
  );
}
async function portrait(input: Buffer, b: Brief) {
  const [ink, paper, accent] = colors[b.style];
  const files: Record<string, Buffer> = {};
  for (const [kind, w, h, size, top] of [
    ["avatar", 1024, 1024, 902, 61],
    ["lockscreen", 1080, 1920, 910, 557],
    ["star-card", 1080, 1350, 880, 180],
  ] as const) {
    const center = w / 2,
      cy = top + size / 2,
      r = size / 2 + 8;
    const first = `<circle cx="${center}" cy="${cy}" r="${r + 19}" fill="${ink}"/><circle cx="${center}" cy="${cy}" r="${r + 4}" fill="${paper}"/><circle cx="${center}" cy="${cy}" r="${r - 4}" fill="${accent}"/>`;
    let accents =
      stamp(center + r * 0.76, cy - r * 0.77, 62, ink) +
      stamp(center - r * 0.83, cy + r * 0.59, 51, accent) +
      stamp(center - r * 0.9, cy + r * 0.43, 31, ink);
    if (kind !== "avatar") {
      const y = top + size + 88;
      accents +=
        `<rect x="65" y="${top - 123}" width="950" height="76" rx="38" fill="${ink}"/>` +
        label("P I X E L P U P    /    M V P", center, top - 72, 35, paper, 840) +
        `<rect x="60" y="${y - 50}" width="960" height="182" rx="28" fill="${paper}" stroke="${ink}" stroke-width="7"/>` +
        label(b.name, center, y + (b.title ? 48 : 77), 94, ink, 850) +
        label(b.title, center, y + 101, 38, ink, 820);
    }
    files[kind] = await combined(sharp(surface(w, h, b.style)), [
      { input: svg(w, h, first) },
      { input: await base(input, size), left: (w - size) / 2, top },
      { input: svg(w, h, accents) },
    ]);
  }
  return files;
}

async function sticker(input: Buffer, b: Brief, i: number) {
  const [ink, paper, accent] = colors[b.style];
  const pose = [-6, 8, 0, 12, -10, -3][i];
  const back = [
    stamp(256, 211, 192, ink),
    `<path d="M48 132H185M26 189H160M41 228H130" stroke="${ink}" stroke-width="23" stroke-linecap="round"/>`,
    `<circle cx="256" cy="215" r="192" fill="${accent}" stroke="${ink}" stroke-width="9"/>`,
    `<rect x="65" y="57" width="382" height="340" rx="85" fill="${ink}"/>`,
    `<ellipse cx="239" cy="243" rx="209" ry="151" fill="${paper}" stroke="${ink}" stroke-width="10"/>`,
    `<path d="M51 361 Q3 164 160 64 Q378 -24 464 213 L425 379Z" fill="${accent}" stroke="${ink}" stroke-width="10"/>`,
  ][i];
  const text = (
    b.pack === "office" ? ["OK", "…", "+1", "?!", "Zz", "BYE"] : ["!", ">>", "×2", "?", "Zz", "♡"]
  )[i];
  const deco =
    stamp(417, 108, 65, ink) +
    label(text, 417, 120, 39, paper, 78) +
    stamp(82, 332, 49, accent) +
    stamp(64, 260, 22, ink);
  const photo = await snap(await base(input, [343, 329, 359, 316, 322, 344][i]))
    .rotate(pose, { background: "#00000000" })
    .png()
    .toBuffer({ resolveWithObject: true });
  return combined(blank(512, 512), [
    { input: svg(512, 512, back) },
    {
      input: photo.data,
      left: Math.round((512 - photo.info.width) / 2) + (i === 1 ? 27 : 0),
      top: Math.round((431 - photo.info.height) / 2),
    },
    { input: svg(512, 512, deco) },
  ]);
}
async function caption(input: Buffer, b: Brief, i: number) {
  const [ink, paper] = colors[b.style];
  const badge =
    `<rect x="27" y="374" width="458" height="111" rx="54" fill="${ink}" stroke="#fffdf6" stroke-width="12"/>` +
    label(b.lines[i], 256, 448, 52, paper, 398);
  return combined(snap(input), [{ input: svg(512, 512, badge) }]);
}
export async function compose(
  masters: Buffer[],
  b: Brief,
  reuse?: { files: Record<string, Buffer>; brief: Brief },
) {
  if (b.kind === "portrait") return portrait(masters[0], b);
  const files: Record<string, Buffer> = {};
  const board: OverlayOptions[] = [];
  for (let i = 0; i < 6; i++) {
    const k = "clean-" + (i + 1),
      l = "sticker-" + (i + 1);
    files[k] = reuse?.files[k] ?? (await sticker(masters[i] || masters[0], b, i));
    files[l] =
      reuse?.brief.lines[i] === b.lines[i] && reuse.files[l] ? reuse.files[l] : await caption(files[k], b, i);
    board.push({ input: files[l], left: (i % 3) * 512, top: Math.floor(i / 3) * 512 });
  }
  files.overview = await combined(blank(1536, 1024, colors[b.style][1]), board);
  return files;
}

export async function preview(files: Record<string, Buffer>, kind: Recipe, trial: boolean) {
  const src = kind === "portrait" ? files["star-card"] : files.overview;
  const width = kind === "portrait" ? 480 : 720,
    height = kind === "portrait" ? 600 : 480;
  const wm = Array.from({ length: 3 }, (_, i) =>
    label(
      "PIXELPUP  /  PREVIEW",
      width / 2,
      147 + i * 147,
      32,
      "#ffffff",
      450,
      `stroke="#272d37" stroke-width="1.2" opacity=".84" transform="rotate(-17 ${width / 2} ${147 + i * 147})"`,
    ),
  ).join("");
  return combined(snap(src).resize(width, height), trial ? [{ input: svg(width, height, wm) }] : []);
}

export async function inspect(files: Record<string, Buffer>, kind: Recipe) {
  const details = [];
  for (const name of formats[kind]) {
    const data = files[name];
    if (!data) throw Error("Missing output: " + name);
    const [w, h] =
      name === "avatar"
        ? [1024, 1024]
        : name === "star-card"
          ? [1080, 1350]
          : name === "lockscreen"
            ? [1080, 1920]
            : name === "overview"
              ? [1536, 1024]
              : [512, 512];
    const meta = await snap(data).metadata();
    if (meta.format !== "png" || meta.width !== w || meta.height !== h)
      throw Error("Wrong file size: " + name);
    const check = await snap(data).resize(48, 48).ensureAlpha().raw().toBuffer();
    if (w === 512 && (!meta.hasAlpha || check[3] > 0)) throw Error("Missing transparency: " + name);
    if (!check.some((x, i) => i % 4 === 3 && x > 128)) throw Error("Empty artwork: " + name);
    details.push({ name, width: w, height: h, digest: checksum(data) });
  }
  if (new Set(details.map((x) => x.digest)).size !== details.length) throw Error("Repeated artwork");
  return details;
}
export function bundle(files: Record<string, Buffer>, kind: Recipe, id: string) {
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        formats[kind].map((name) => [kind + "-" + id.slice(0, 8) + "/" + name + ".png", files[name]]),
      ),
      { level: 0 },
    ),
  );
}

export async function artPreview(master: Buffer, marked: boolean) {
  const data = await base(master, 384);
  if (!marked) return data;
  return combined(snap(data), [
    {
      input: svg(
        384,
        384,
        label(
          "PIXELPUP  /  PREVIEW",
          192,
          202,
          26,
          "#ffffff",
          340,
          'stroke="#272d37" stroke-width=".9" opacity=".85" transform="rotate(-17 192 202)"',
        ),
      ),
    },
  ]);
}
