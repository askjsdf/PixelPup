import { centered, clampPlacement, frame, type Placement } from "./project";

export type Point = { x: number; y: number };
export const sheetWidth = frame.w + frame.b * 2;
export const sheetHeight = frame.h + frame.b * 2;
export const framePercent = (100 * frame.size) / sheetWidth;
const span = ([a, b]: Point[]) => b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;

export function drag(original: Placement, width: number, start: Point[], end: Point[]): Placement {
  if (!width || !start.length || start.length !== end.length) return original;
  const unit = frame.size * width / sheetWidth / 100;
  if (start.length > 1) {
    const initial = span(start);
    return initial < 1 ? original : clampPlacement({ ...original, scale: original.scale * span(end) / initial });
  }
  return clampPlacement({
    x: original.x + (end[0].x - start[0].x) / unit,
    y: original.y + (end[0].y - start[0].y) / unit,
    scale: original.scale,
  });
}

export function position(p: Placement) {
  const x = frame.cx + frame.size * p.x / 100;
  const y = frame.cy + frame.size * p.y / 100;
  const size = frame.size * p.scale / 100;
  return {
    x, y, size,
    left: 100 * (x + frame.b) / sheetWidth + "%",
    top: 100 * (y + frame.b) / sheetHeight + "%",
  };
}

export function same(a: Placement, b: Placement) {
  return a.x === b.x && a.y === b.y && a.scale === b.scale;
}

export function hint(text: string, p: Placement) {
  const words = text.trim().toLowerCase();
  let candidate: Placement;
  if (/^(reset|restore|复位)$/.test(words)) candidate = centered;
  else if (/^(center|centre|居中)$/.test(words)) candidate = { ...p, x: 0, y: 0 };
  else if (/^(bigger|zoom in|放大)$/.test(words)) candidate = { ...p, scale: p.scale + 20 };
  else if (/^(smaller|zoom out|缩小)$/.test(words)) candidate = { ...p, scale: p.scale - 20 };
  else if (/^(left|move left|向左)$/.test(words)) candidate = { ...p, x: p.x - 6 };
  else if (/^(right|move right|向右)$/.test(words)) candidate = { ...p, x: p.x + 6 };
  else if (/^(up|move up|向上)$/.test(words)) candidate = { ...p, y: p.y - 6 };
  else if (/^(down|move down|向下)$/.test(words)) candidate = { ...p, y: p.y + 6 };
  else return { next: p, message: "Try “bigger”, “smaller”, “center”, “left”, “right”, “up”, “down” or “reset”." };
  const next = clampPlacement(candidate);
  const message = same(next, p) ? "Already there! Try another adjustment." :
    "Woof! Your portrait is now at " + next.scale + "% · X " + next.x + " · Y " + next.y + ".";
  return { next, message };
}
