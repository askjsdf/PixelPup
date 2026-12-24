// Shared millimetre and composition rules. No browser state is used for prepress.
export type Stock = {
  key: string;
  name: string;
  version: number;
  enabled: boolean;
  faces: string[];
  width: number;
  height: number;
  dpi: number;
  bleed: number;
  safe: number;
  factory: string;
  weight: number;
  material: string;
  qty: number;
  refundWeight: number;
};
export type Box = {
  tier: string;
  name: string;
  price: number;
  priceVersion: number;
  gift: number;
  enabled: boolean;
  version: number;
  items: string[];
  colors: string[];
};
export type Preset = { box: Box; skus: Stock[] };
export type Layer = {
  asset?: string;
  x?: number;
  y?: number;
  scale?: number;
  background?: string;
  title?: string;
};
export type Design = {
  templates?: Record<string, number>;
  pet: string;
  tier: string;
  main: string;
  color: string;
  note: string;
  items: Record<string, string>;
  faces: Record<string, Layer>;
};
export type Face = { piece: string; side: string; key: string; sku: Stock; label: string; note: boolean };
export type Preview = {
  key: string;
  hash: string;
  thumb: string;
  error?: string;
  width: number;
  height: number;
  asset: string;
  dpi: number;
};
export const usd = (n: number) => "$" + (n / 100).toFixed(2);
export const tones = ["#fff8e8", "#e5f4f1", "#ffe0d3", "#f6efb2", "#dae6ff", "#f4dfe6"];
export const labels: Record<string, string> = {
  draft: "Draft",
  awaiting: "Awaiting payment",
  review: "Checking print files",
  released: "Waiting for workshop",
  producing: "In production",
  packing: "Quality check",
  labelled: "Waiting for pickup",
  shipped: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export function facesOf(skus: Stock[]): Face[] {
  return skus.flatMap((s) =>
    Array.from({ length: s.qty }, (_, index) => {
      const piece = s.key + "-" + (index + 1);
      return s.faces.map((side) => ({
        sku: s,
        piece,
        key: piece + "." + side,
        side,
        label: s.name + (s.qty > 1 ? " " + (index + 1) : ""),
        note: s.key === "card" && side === "back",
      }));
    }).flat(),
  );
}
export function artwork(design: Design, f: Face) {
  return f.note ? "" : design.faces[f.key]?.asset || design.items[f.piece] || design.main;
}
const escape = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function lines(text: string) {
  const rows: string[] = [];
  for (const raw of text.split("\n")) {
    let row = "",
      length = 0;
    for (const c of raw) {
      const weight = /[\u0000-\u00ff]/.test(c) ? 1 : 2;
      if (length + weight > 27) {
        rows.push(row);
        row = "";
        length = 0;
      }
      row += c;
      length += weight;
    }
    rows.push(row);
  }
  return rows;
}
export function geometry(f: Face, d: Design) {
  const s = f.sku,
    l = d.faces[f.key] || {};
  const round = ["suncatcher", "keychain", "sticker"].includes(s.key);
  const folded = s.key === "bandana";
  const h = s.height,
    w = s.width,
    b = s.bleed;
  const withName = ["pillow", "tote", "blanket", "card"].includes(s.key) && !f.note;
  const max = Math.min(w - 2 * s.safe, h - 2 * s.safe),
    size = max * (folded ? 0.32 : round ? 0.58 : withName ? 0.65 : 0.76);
  const cx = w / 2 + (size * (l.x || 0)) / 100;
  const cy =
    (folded ? h * 0.32 : round ? h * 0.54 : withName ? h * 0.435 : h * 0.5) + (size * (l.y || 0)) / 100;
  const key = s.key,
    border = key === "pillow" ? max * 0.16 : round ? Math.min(w, h) / 2 : 0;
  const width = Math.round(((w + 2 * b) / 25.4) * s.dpi),
    height = Math.round(((h + 2 * b) / 25.4) * s.dpi);
  return { l, w, h, b, max, withName, round, folded, size, cx, cy, width, height, border };
}
export function proofSVG(
  f: Face,
  d: Design,
  name: string,
  picture: string,
  mode: "safe" | "plate" | "cut" | "white" = "plate",
) {
  const s = f.sku,
    g = geometry(f, d),
    { l, w, h, b, max, withName, round, folded, size, cx, cy, width, height, border } = g;
  const bg = tones.includes(l.background || "") ? l.background : tones[0];
  const ink = "#272d37",
    accent = bg === "#ffe0d3" ? "#a83026" : "#0a756e";
  const hole = ["suncatcher", "keychain"].includes(s.key);
  const token = f.key.replace(/[^a-z0-9]/gi, "");
  const frame = (inset: number) =>
    folded
      ? '<path d="M' +
        inset * 2 +
        " " +
        inset +
        " H" +
        (w - inset * 2) +
        " L" +
        w / 2 +
        " " +
        (h - inset * 2) +
        'Z"/>'
      : '<rect x="' +
        inset +
        '" y="' +
        inset +
        '" width="' +
        (w - inset * 2) +
        '" height="' +
        (h - inset * 2) +
        '" rx="' +
        border +
        '"/>';
  const ring = hole
    ? '<circle cx="' + w / 2 + '" cy="' + h * 0.09 + '" r="' + Math.min(2.5, h * 0.038) + '"/>'
    : "";
  const title = l.title == null ? name : l.title;
  const font = Math.min(max * 0.115, (w - 2 * s.safe) / (Math.max(4, Array.from(title).length) * 1.06));
  const caption = (x: number, y: number, str: string, fontSize: number, color = ink) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    fontSize +
    '" fill="' +
    color +
    '" font-family="sans-serif" font-weight="bold" text-anchor="middle">' +
    escape(str) +
    "</text>";
  const artSize = (size * (l.scale || 100)) / 100;
  const circle = s.key !== "tote" && s.key !== "card";
  let marks = "";
  if (f.note) {
    const rows = lines(d.note),
      sz = Math.min((w - 2 * s.safe) / 28, (h - 2 * s.safe) / 11);
    marks += rows
      .map((t, i) => caption(w / 2, h / 2 + (i - (rows.length - 1) / 2) * sz * 1.42 + sz * 0.3, t, sz))
      .join("");
  } else if (picture) {
    marks +=
      '<defs><clipPath id="crop' +
      token +
      '"><rect x="' +
      (cx - size / 2) +
      '" y="' +
      (cy - size / 2) +
      '" width="' +
      size +
      '" height="' +
      size +
      '" rx="' +
      (circle ? size / 2 : size * 0.05) +
      '"/></clipPath></defs>';
    marks +=
      '<rect x="' +
      (cx - size / 2) +
      '" y="' +
      (cy - size / 2) +
      '" width="' +
      size +
      '" height="' +
      size +
      '" rx="' +
      (circle ? size / 2 : size * 0.05) +
      '" fill="#ffffff" stroke="' +
      ink +
      '" stroke-width="' +
      max * 0.009 +
      '"/>';
    marks +=
      '<image clip-path="url(#crop' +
      token +
      ')" xlink:href="' +
      escape(picture) +
      '" x="' +
      (cx - artSize / 2) +
      '" y="' +
      (cy - artSize / 2) +
      '" width="' +
      artSize +
      '" height="' +
      artSize +
      '" preserveAspectRatio="xMidYMid slice"/>';
    if (withName) marks += caption(w / 2, h * 0.855, title, font);
  }
  const dots =
    folded || s.key === "blanket"
      ? '<defs><pattern id="dots' +
        token +
        '" width="' +
        max * 0.14 +
        '" height="' +
        max * 0.14 +
        '" patternUnits="userSpaceOnUse"><path fill="' +
        accent +
        '" opacity=".5" transform="scale(' +
        max * 0.008 +
        ')" d="M7 0L9 5 14 7 9 9 7 14 5 9 0 7 5 5Z"/></pattern></defs><rect x="' +
        -b +
        '" y="' +
        -b +
        '" width="' +
        (w + 2 * b) +
        '" height="' +
        (h + 2 * b) +
        '" fill="url(#dots' +
        token +
        ')"/>'
      : "";
  const plate =
    '<rect x="' +
    -b +
    '" y="' +
    -b +
    '" width="' +
    (w + 2 * b) +
    '" height="' +
    (h + 2 * b) +
    '" fill="' +
    bg +
    '"/>' +
    dots +
    '<g fill="none" stroke="' +
    accent +
    '" stroke-width="' +
    max * 0.012 +
    '">' +
    frame(Math.min(s.safe * 0.6, max * 0.045)) +
    "</g>" +
    marks;
  const guides =
    '<g fill="none" stroke="#bb3457" stroke-width="' + max * 0.005 + '">' + frame(0) + ring + "</g>";
  const body =
    mode === "white"
      ? '<g fill="#fff">' + frame(0) + "</g>"
      : mode === "cut"
        ? guides
        : mode === "safe"
          ? plate +
            guides +
            '<g fill="none" stroke="#006e76" stroke-width="' +
            max * 0.005 +
            '" stroke-dasharray="' +
            max * 0.025 +
            '">' +
            frame(s.safe) +
            "</g>"
          : plate;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="' +
    [-b, -b, w + 2 * b, h + 2 * b].join(" ") +
    '" width="' +
    width +
    '" height="' +
    height +
    '">' +
    body +
    "</svg>"
  );
}

export function versions(c: Preset) {
  return Object.fromEntries(c.skus.map((s) => [s.key, s.version]));
}
export function boxChange(d: Design, from: Preset, to: Preset) {
  const previous = d.templates ?? versions(from);
  const same = to.skus.filter((s) => previous[s.key] === s.version);
  const redo = to.skus.filter((s) => previous[s.key] !== undefined && previous[s.key] !== s.version);
  const added = to.skus.filter((s) => previous[s.key] === undefined);
  const removed = Object.keys(previous).filter((k) => !to.skus.some((s) => s.key === k));
  const side = facesOf(same);
  const next: Design = {
    ...d,
    tier: to.box.tier,
    templates: versions(to),
    color: to.box.colors.includes(d.color) ? d.color : to.box.colors[0],
    note: side.some((f) => f.note) ? d.note : "",
    items: Object.fromEntries(Object.entries(d.items).filter(([k]) => side.some((f) => f.piece === k))),
    faces: Object.fromEntries(Object.entries(d.faces).filter(([k]) => side.some((f) => f.key === k))),
  };
  return {
    next,
    redo: redo.map((s) => s.name),
    keep: same.map((s) => s.name),
    add: added.map((s) => s.name),
    remove: removed.map((k) => from.skus.find((s) => s.key === k)?.name || k),
  };
}
export function bindings(d: Design, faces: Face[]) {
  return faces
    .filter((f) => f.side === f.sku.faces[0])
    .map((f) => {
      const sides = faces.filter((x) => x.piece === f.piece);
      const follows = sides.filter((x) => !x.note && !d.faces[x.key]?.asset);
      return {
        face: f,
        sides,
        follows,
        usesMain: !d.items[f.piece] && follows.length > 0,
        custom: !!d.items[f.piece] || sides.some((x) => d.faces[x.key]?.asset),
      };
    });
}
