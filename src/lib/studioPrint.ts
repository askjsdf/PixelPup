import type { PaletteOption, StyleSlug } from "@/types/studio";
import { type Finish, getFinish } from "./looks";
import { ART_PALETTES } from "./brandData";

export const printRecipes: Record<Finish, StyleSlug> = {
  graphic: "modern-editorial", pop: "modern-editorial", wash: "storybook-gouache", club: "varsity-vintage"
};

export function printFinish(id: string | null): Finish | undefined {
  return id === "graphic" || id === "pop" || id === "wash" || id === "club" ? id : undefined;
}

export function printPalette(id: string): PaletteOption {
  const finish = printFinish(id);
  if (!finish) return ART_PALETTES.find(p => p.id === id) ?? ART_PALETTES[0];
  const { ink, paper, name } = getFinish(finish);
  return { id, name, bgHex: ink, accentHex: paper, textHex: "#fffaf0", safeForWhiteDogs: true };
}

// One 48-unit repeat shared by the SVG preview and the 3D fabric.
export const fabricPrint: Record<Finish, { path: string; color: string; base?: string }> = {
  graphic: { base: "#1336a6", color: "#f1f4ff", path: "M12 3Q13 11 20 12Q13 13 12 21Q11 13 4 12Q11 11 12 3Z M36 29Q37 35 42 36Q37 37 36 43Q35 37 30 36Q35 35 36 29Z" },
  pop: { color: "#ffedce", path: "M0 0H24V24H0Z M24 24H48V48H24Z" },
  wash: { color: "#98cce0", path: "M24 20C4 2 2 24 20 24 2 44 24 46 24 28 44 46 46 24 28 24 46 4 24 2 24 20Z" },
  club: { color: "#d8e790", path: "M0 0H12L0 12Z M48 0V12L12 48H0Z M0 18 18 0H22L0 22Z M48 18V22L22 48H18Z" },
};

export function drawFabric(ctx: CanvasRenderingContext2D, finish: Finish) {
  const { width, height } = ctx.canvas;
  const pattern = fabricPrint[finish];
  const motif = new Path2D(pattern.path);
  ctx.save();
  ctx.fillStyle = pattern.base ?? getFinish(finish).ink;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = pattern.color;
  ctx.scale(width / 288, width / 288);
  for (let y = 0; y < 288 * height / width; y += 48) {
    for (let x = 0; x < 288; x += 48) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fill(motif);
      ctx.restore();
    }
  }
  ctx.restore();
}

// Transparent margins differ across portraits. Fit the visible artwork on
// the ivory tote, reserving space for the name even on dogs with tall ears.
export function fitTotePortrait(ctx: CanvasRenderingContext2D) {
  const side = ctx.canvas.width;
  const { data } = ctx.getImageData(0, 0, side, side);
  let x0 = side, x1 = 0, y0 = side, y1 = 0;
  for (let y = 0; y < side; y += 4) for (let x = 0; x < side; x += 4) {
    if (data[4 * (y * side + x) + 3] < 28) continue;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (x1 <= x0 || y1 <= y0) return undefined;
  const scale = Math.min(.56 / (x1 - x0), .72 / (y1 - y0));
  const height = (y1 - y0) * scale;
  return {
    left: .5 - (x0 + x1) * scale / 2, top: .46 - (y0 + y1) * scale / 2,
    size: side * scale, nameY: .59 + height / 2,
  };
}

// A local color proof only. Uploaded pixels are never sent to a generator.
const inks: Record<Finish, number[][]> = {
  graphic: [[5,13,41],[24,58,180],[92,148,248],[234,245,255]],
  pop: [[45,24,34],[188,32,23],[255,140,66],[255,242,194]],
  wash: [[44,59,85],[103,136,155],[246,181,135],[253,249,239]],
  club: [[6,44,34],[51,101,54],[225,136,48],[248,240,198]],
};

export function drawProof(ctx: CanvasRenderingContext2D, img: HTMLImageElement, finish: Finish) {
  const size = ctx.canvas.width;
  const { paper, ink } = getFinish(finish);
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.scale(size / 1024, size / 1024);
  const frame = new Path2D();
  if (finish === "graphic") frame.roundRect(89, 64, 846, 896, [420,420,44,44]);
  if (finish === "pop") frame.roundRect(63, 63, 898, 898, 130);
  if (finish === "club") frame.arc(512, 512, 438, 0, 2 * Math.PI);
  if (finish === "wash") {
    for (let i = 0; i < 16; i++) {
      const a = 2 * Math.PI * i / 16;
      const x = 512 + 355 * Math.cos(a), y = 512 + 355 * Math.sin(a);
      frame.moveTo(x + 108, y);
      frame.arc(x, y, 108, 0, 2 * Math.PI);
    }
    frame.moveTo(882,512);
    frame.arc(512,512,370,0,2*Math.PI);
  }
  ctx.clip(frame);
  if (finish === "wash") ctx.filter = "blur(" + size / 440 + "px)";
  ctx.drawImage(img, (img.width-side)/2, (img.height-side)/2, side, side, 48,48,928,928);
  ctx.restore();

  // Stretch midtones between pigments, retaining highlights and dark eyes.
  const pixels = ctx.getImageData(0,0,size,size);
  const rgb = pixels.data;
  const ramp = inks[finish];
  for (let i=0; i<rgb.length; i+=4) {
    if (!rgb[i+3]) continue;
    const y = (rgb[i]*.25 + rgb[i+1]*.64 + rgb[i+2]*.11) / 255;
    const v = Math.min(2.999, Math.max(0, (y-.04)*3.32));
    const lo = Math.floor(v);
    const blend = finish === "wash" ? v-lo : Math.round((v-lo)*2)/2;
    const keep = finish === "wash" ? .68 : finish === "graphic" ? .05 : .22;
    for (let c=0; c<3; c++) {
      const color = ramp[lo][c]*(1-blend) + ramp[lo+1][c]*blend;
      rgb[i+c] = rgb[i+c]*keep + color*(1-keep);
    }
  }
  ctx.putImageData(pixels,0,0);
  ctx.save();
  ctx.scale(size/1024, size/1024);
  if (finish === "pop") {
    ctx.clip(frame);
    for (let i=0;i<14;i++) for (let j=0;j<14;j++) {
      if (i>0 && i<13 && j>0 && j<13) continue;
      ctx.fillStyle = (i+j)%2 ? ink : paper;
      ctx.fillRect(63+i*64.15,63+j*64.15,65,65);
    }
  } else if (finish === "graphic" || finish === "club") {
    ctx.strokeStyle = paper;
    ctx.lineWidth = 34;
    ctx.stroke(frame);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 15;
    ctx.stroke(frame);
    if (finish === "club") {
      ctx.lineWidth = 9;
      ctx.strokeStyle = paper;
      ctx.beginPath();
      ctx.arc(512,512,399,0,2*Math.PI);
      ctx.stroke();
    }
  }
  ctx.restore();
}
