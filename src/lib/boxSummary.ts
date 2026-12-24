import { PIXELPUP_VI } from "./brandData";
import { getFinish, type Finish } from "./looks";
import { fabricPrint } from "./studioPrint";

// Deliberately accept only the rendered portrait and shareable design details.
type BoxSummary = {
  artwork: string;
  name: string;
  tier: string;
  priceUsd: number;
  finish?: Finish;
  styleName: string;
  color: { name: string; hex: string };
  items: string[];
};

export async function renderBoxSummary(box: BoxSummary) {
  if (!box.artwork.startsWith("data:image/png;base64,")) throw new Error("Expected a local portrait");
  const portrait = new Image();
  portrait.src = box.artwork;
  await Promise.all([portrait.decode(), document.fonts.ready]);

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1440;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const { coral, teal, slate } = PIXELPUP_VI;
  const { ink, paper } = box.finish ? getFinish(box.finish) : { ink: coral, paper: "#b3e5e4" };
  const fonts = getComputedStyle(document.documentElement);
  function face(family: string, size: number, weight = 700) {
    return weight + " " + size + "px " + (fonts.getPropertyValue("--font-" + family).trim() || "sans-serif");
  }
  const caption = face("mono", 28, 500);
  const ivory = "#faf8ef";
  ctx.fillStyle = ivory;
  ctx.fillRect(0, 0, 1080, 1440);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1080, 798);

  // The five-square mark and the same repeat used on the studio fabric.
  ctx.fillStyle = coral;
  ctx.fillRect(60, 56, 16, 16);
  ctx.fillRect(92, 88, 16, 16);
  ctx.fillStyle = teal;
  ctx.fillRect(92, 56, 16, 16);
  ctx.fillRect(76, 72, 16, 16);
  ctx.fillRect(60, 88, 16, 16);
  ctx.font = face("display", 43);
  ctx.fillStyle = slate;
  ctx.fillText("pixelpup", 124, 92);
  ctx.textAlign = "right";
  ctx.font = caption;
  ctx.fillText("GIFT BOX PREVIEW", 1020, 90);
  // Full-height artwork (e.g. a bandana tip) needs clearance above the name.
  ctx.drawImage(portrait, 279, 92, 522, 522);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const title = box.name.toUpperCase();
  ctx.font = face("poster", 126, 400);
  const scale = Math.min(1, 936 / Math.max(1, ctx.measureText(title).width));
  ctx.font = face("poster", Math.floor(126 * scale), 400);
  ctx.fillStyle = ink;
  ctx.fillText(title, 540, 703, 936);
  ctx.save();
  ctx.translate(0, 798);
  if (box.finish) {
    const fabric = fabricPrint[box.finish];
    ctx.fillStyle = fabric.base ?? ink;
    ctx.fillRect(0, 0, 1080, 36);
    ctx.scale(.75, .75);
    ctx.fillStyle = fabric.color;
    const stamp = new Path2D(fabric.path);
    for (let i = 0; i < 30; i++) {
      ctx.fill(stamp);
      ctx.translate(48, 0);
    }
  } else {
    ctx.fill(new Path2D("M0 0 Q110 24 270 6 T540 6 T810 6 T1080 6 V36 H0Z"));
  }
  ctx.restore();

  ctx.fillStyle = slate;
  ctx.textAlign = "left";
  ctx.font = face("display", 66);
  ctx.fillText(box.tier, 60, 914, 674);
  ctx.textAlign = "right";
  ctx.font = face("display", 52);
  ctx.fillText("$" + box.priceUsd + " USD", 1020, 914);
  ctx.textAlign = "left";
  ctx.fillRect(60, 974, 960, 3);
  ctx.font = caption;
  ctx.fillText("DESIGN", 60, 1030);
  ctx.fillText("BOX COLOR", 564, 1030);
  ctx.font = face("display", 46);
  ctx.fillText(box.styleName, 60, 1085, 462);
  ctx.fillText(box.color.name, 622, 1085, 398);
  ctx.beginPath();
  ctx.arc(585, 1083, 20, 0, 2 * Math.PI);
  ctx.fillStyle = box.color.hex;
  ctx.fill();
  ctx.strokeStyle = slate;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = slate;
  ctx.fillRect(60, 1140, 960, 2);
  ctx.font = face("sans", 34, 600);
  box.items.forEach((label, i) => {
    const x = i % 2 ? 564 : 60;
    const y = 1190 + Math.floor(i / 2) * 52;
    ctx.fillStyle = ink;
    ctx.fillRect(x, y - 7, 14, 14);
    ctx.fillStyle = slate;
    ctx.fillText(label, x + 34, y, 422);
  });
  ctx.fillRect(0, 1340, 1080, 100);
  ctx.fillStyle = ivory;
  ctx.textAlign = "center";
  ctx.font = face("sans", 32, 600);
  ctx.fillText("Estimated price before shipping. Orders aren’t open yet.", 540, 1390, 972);
  return canvas.toDataURL("image/jpeg", .94);
}
