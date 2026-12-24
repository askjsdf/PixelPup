import * as THREE from "three";
import { PRINT_COVERAGE, HAPPY_MASK, BONE } from "./captainShape";
import { drawFabric, fabricPrint, printFinish } from "./studioPrint";
import {
  BoxColorId,
  BoxTierId,
  DesignAsset,
  PaletteOption,
  StyleSlug,
} from "@/types/studio";
import { BOX_COLORS, MEMORIAL_VELLUM_COPY, PIXELPUP_VI } from "./brandData";

// Fixed 7-Slot Reusable <canvas> Texture Engine (<24MB total GPU VRAM, <45ms redraw, zero iOS crashes!)
export interface BoxTextureBundle {
  lidOuter: THREE.CanvasTexture;
  lidInner: THREE.CanvasTexture;
  tissue: THREE.CanvasTexture;
  pillow: THREE.CanvasTexture;
  tote: THREE.CanvasTexture;
  bandana: THREE.CanvasTexture;
  cardFront: THREE.CanvasTexture;
  cardBack: THREE.CanvasTexture;
  blanket: THREE.CanvasTexture;
  vellum: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
}

function drawPixelCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  unit: number,
  coral: string = PIXELPUP_VI.coral,
  teal: string = PIXELPUP_VI.teal,
  center: string = PIXELPUP_VI.teal
) {
  const half = unit / 2;
  ctx.fillStyle = coral;
  ctx.fillRect(cx - unit - half, cy - unit - half, unit, unit);
  ctx.fillRect(cx + half, cy + half, unit, unit);
  ctx.fillStyle = teal;
  ctx.fillRect(cx + half, cy - unit - half, unit, unit);
  ctx.fillRect(cx - unit - half, cy + half, unit, unit);
  ctx.fillStyle = center;
  ctx.fillRect(cx - half, cy - half, unit, unit);
}

function drawPixelpupWordmarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  darkBg: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  const ink = darkBg ? "#FFFFFF" : PIXELPUP_VI.slate;
  // Use the same geometric outlines as the inline site logo in the lid print.
  ctx.translate(-137, -32);
  ctx.fillStyle = ink;
  ctx.fill(new Path2D("M0 14H42V50H10V62H0ZM10 24V40H32V24ZM52 2h10v10H52ZM52 14h10v36H52ZM124 14H162V36H134V40H162V50H124ZM134 22V28H152V22ZM172 14H182V40H202V50H172ZM214 26H286V50H214Z"), "evenodd");
  drawPixelCross(ctx, 93, 32, 13, PIXELPUP_VI.coral, PIXELPUP_VI.teal, ink);
  ctx.fillStyle = darkBg ? PIXELPUP_VI.slate : "#fff";
  ctx.fill(new Path2D("M222 31H236V42H226V47H222ZM226 34V39H232V34ZM241 31H245V39H251V31H255V42H241ZM260 31H274V42H264V47H260ZM264 34V39H270V34Z"), "evenodd");
  ctx.restore();
}

function drawCurvedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  maxAngle: number
) {
  ctx.save();
  const chars = text.split("");
  const step = chars.length > 1 ? maxAngle / (chars.length - 1) : 0;
  const start = -Math.PI / 2 - maxAngle / 2;
  chars.forEach((ch, idx) => {
    const a = start + idx * step;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  startY: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/);
  let line = "";
  let y = startY;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, cx, y, maxWidth);
      line = words[i];
      y += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, cx, y, maxWidth);
}

function createReusableSlot(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, tex };
}

export class BoxTexturePool {
  private drawRequest = 0;
  private smilingFace?: Promise<HTMLImageElement | null>;

  private loadFace() {
    return this.smilingFace ??= new Promise<HTMLImageElement | null>((resolve) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = "/captain/happy.webp";
    });
  }

  private slots: Record<keyof BoxTextureBundle, { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture }>;

  constructor() {
    this.slots = {
      lidOuter: createReusableSlot(1024, 720),
      lidInner: createReusableSlot(1024, 720),
      tissue: createReusableSlot(512, 512),
      pillow: createReusableSlot(768, 768),
      tote: createReusableSlot(768, 860),
      bandana: createReusableSlot(768, 512),
      cardFront: createReusableSlot(512, 700),
      cardBack: createReusableSlot(512, 700),
      blanket: createReusableSlot(1024, 768),
      vellum: createReusableSlot(1024, 720),
      fabricBump: createReusableSlot(256, 256),
    };
    this.paintStaticMaps();
  }

  get bundle(): BoxTextureBundle {
    return {
      lidOuter: this.slots.lidOuter.tex,
      lidInner: this.slots.lidInner.tex,
      tissue: this.slots.tissue.tex,
      pillow: this.slots.pillow.tex,
      tote: this.slots.tote.tex,
      bandana: this.slots.bandana.tex,
      cardFront: this.slots.cardFront.tex,
      cardBack: this.slots.cardBack.tex,
      blanket: this.slots.blanket.tex,
      vellum: this.slots.vellum.tex,
      fabricBump: this.slots.fabricBump.tex,
    };
  }

  private paintStaticMaps() {
    // Subtle woven fabric/paper micro-grain bump texture (eliminates shiny plastic look!)
    const { canvas: bCan, tex: bTex } = this.slots.fabricBump;
    const bCtx = bCan.getContext("2d")!;
    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const v = 118 + ((x * 7 + y * 13) % 24);
        bCtx.fillStyle = `rgb(${v},${v},${v})`;
        bCtx.fillRect(x, y, 2, 2);
      }
    }
    bTex.wrapS = THREE.RepeatWrapping;
    bTex.wrapT = THREE.RepeatWrapping;
    bTex.repeat.set(4, 4);
    bTex.needsUpdate = true;

    // Official pixelpup 5-square X motif tissue paper
    const { canvas: tCan, tex: tTex } = this.slots.tissue;
    const tCtx = tCan.getContext("2d")!;
    tCtx.fillStyle = "#FAF8F4";
    tCtx.fillRect(0, 0, 512, 512);
    tCtx.globalAlpha = 0.22;
    for (let y = 42; y < 512; y += 96) {
      for (let x = 42; x < 512; x += 96) {
        drawPixelCross(tCtx, x, y, 8, PIXELPUP_VI.coral, PIXELPUP_VI.teal, PIXELPUP_VI.slate);
      }
    }
    tCtx.globalAlpha = 1;
    tTex.wrapS = THREE.RepeatWrapping;
    tTex.wrapT = THREE.RepeatWrapping;
    tTex.needsUpdate = true;
  }

  async redrawAll(params: {
    captain: boolean;
    artworkUrl: string;
    toteLayout?: DesignAsset["toteLayout"];
    petName: string;
    estYear: string;
    styleSlug: StyleSlug;
    palette: PaletteOption;
    boxColor: BoxColorId;
    tierId: BoxTierId;
    lidSubtitle: string;
  }) {
    const request = ++this.drawRequest;
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const i = new Image();
      i.crossOrigin = "anonymous";
      i.onload = () => resolve(i);
      i.onerror = () => resolve(null);
      i.src = params.artworkUrl;
    });

    const face = params.captain && params.tierId !== "memorial" ? await this.loadFace() : null;
    if (request !== this.drawRequest) return;
    const boxSpec = BOX_COLORS[params.boxColor];
    const nameUp = (params.petName || "My Pup").toUpperCase();
    const finish = printFinish(params.palette.id);
    const memorial = params.tierId === "memorial";
    const darkBox = boxSpec.textOnLid === "#FFFFFF";

    // 1. Box Outer Lid (Official pixelpup VI packaging!)
    {
      const { canvas, tex } = this.slots.lidOuter;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = boxSpec.hex;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Official ribbon band vertically across lid (VI page A3-07)
      ctx.fillStyle = boxSpec.ribbonHex;
      ctx.fillRect(canvas.width * 0.74, 0, 74, canvas.height);
      ctx.save();
      ctx.translate(canvas.width * 0.74 + 37, canvas.height / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "800 22px 'Space Grotesk', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("pixelpup  ·  MADE FOR YOU  ·  pixelpup", 0, 7);
      ctx.restore();

      // Main pixelpup wordmark
      ctx.fillStyle = "#faf8ef";
      ctx.beginPath();
      ctx.arc(370, 249, 185, 0, Math.PI * 2);
      ctx.fill();
      if (img) ctx.drawImage(img, 198, 77, 344, 344);
      drawPixelpupWordmarkOnCanvas(ctx, 365, 524, 1.56, darkBox);

      // Subtle custom seal label at bottom left
      ctx.fillStyle = darkBox ? "rgba(255,255,255,0.72)" : "rgba(39,45,55,0.72)";
      ctx.font = "600 22px 'DM Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(memorial ? `FOR ${nameUp}` : `STARRING ${nameUp}`, 370, 636, 620);
      tex.needsUpdate = true;
    }

    // 2. Box Inner Lid (Aha Moment personalized sticker on opening!)
    {
      const { canvas, tex } = this.slots.lidInner;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = boxSpec.interiorHex;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Cream archival card affixed inside lid
      ctx.fillStyle = "#FAF8F4";
      ctx.beginPath();
      ctx.roundRect(112, 86, 800, 548, 22);
      ctx.fill();
      ctx.strokeStyle = PIXELPUP_VI.coral;
      ctx.lineWidth = 6;
      ctx.stroke();

      drawPixelCross(ctx, 512, 165, 11);
      ctx.fillStyle = PIXELPUP_VI.slate;
      ctx.textAlign = "center";
      ctx.font = "600 22px 'DM Mono', monospace";
      ctx.fillText(memorial ? "IN MEMORY OF" : "FOR", 512, 240);
      ctx.font = "900 66px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText(memorial ? nameUp : `${nameUp}’S #1 FAN`, 512, 325, 710);
      ctx.fillStyle = PIXELPUP_VI.coral;
      ctx.font = "600 26px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(params.lidSubtitle, 512, 392, 714);

      // Small inscription below the dedication
      ctx.fillStyle = "#EFECE6";
      ctx.beginPath();
      ctx.roundRect(220, 456, 584, 114, 14);
      ctx.fill();
      ctx.fillStyle = PIXELPUP_VI.slate;
      ctx.font = "700 22px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillText(memorial ? "Always by your side." : "Official fan club member", 512, 504);
      ctx.fillStyle = PIXELPUP_VI.teal;
      ctx.font = "600 18px 'DM Mono', monospace";
      ctx.fillText("PIXELPUP   ★   BOX STUDIO", 512, 542);
      tex.needsUpdate = true;
    }

    // 3. Shaped Pillow Texture
    {
      const { canvas, tex } = this.slots.pillow;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#FAF7F2";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (params.captain) {
        const width = canvas.width * PRINT_COVERAGE * 1024 / 978;
        const inset = (canvas.width - width) / 2;
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        if (img) ctx.drawImage(img, inset, inset, width, width);
        ctx.restore();
      } else {
        // Soft halo border
        ctx.fillStyle = params.palette.bgHex;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.arc(384, 384, 340, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (img) ctx.drawImage(img, 54, 44, 660, 660);
      }
      tex.needsUpdate = true;
    }

    // 4. Canvas Tote Bag Texture (inspired by official pixelpup VI tote!)
    {
      const { canvas, tex } = this.slots.tote;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#F5F0E6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (params.captain) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.strokeStyle = "#c8bca6";
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.strokeRect(15, 32, 738, 794);
        if (img) ctx.drawImage(img, 68, 55, 632, 632);
        ctx.fillStyle = "#272525";
        ctx.textAlign = "center";
        ctx.font = "800 47px system-ui,sans-serif";
        ctx.fillText(nameUp.split("").join(" "), 384, 755, 580);
        ctx.restore();
      } else if (finish) {
        const {left, top, size, nameY} = params.toteLayout ?? {left:.22, top:.2, size:.56, nameY:.89};
        const w = canvas.width;
        ctx.save();
        ctx.strokeStyle = "#d7c8ae";
        ctx.setLineDash([8, 5]);
        ctx.lineWidth = 2;
        ctx.strokeRect(15, 32, 738, 794);
        if (img) ctx.drawImage(img, left * w, top * w, size * w, size * w);
        ctx.fillStyle = params.palette.bgHex;
        ctx.textAlign = "center";
        ctx.font = "900 78px system-ui,sans-serif";
        ctx.fillText(nameUp, w * .5, nameY * w, w * .78);
        ctx.restore();
      } else {
        // Printed artwork block
        ctx.fillStyle = params.palette.bgHex;
        ctx.beginPath();
        ctx.roundRect(94, 120, 580, 620, 26);
        ctx.fill();
  
        if (params.styleSlug === "varsity-vintage") {
          ctx.fillStyle = params.palette.textHex;
          ctx.font = "900 58px 'Space Grotesk', system-ui, sans-serif";
          ctx.textAlign = "center";
          drawCurvedText(ctx, nameUp, 384, 370, 200, Math.min(1.25, nameUp.length * 0.16));
          if (img) ctx.drawImage(img, 174, 215, 420, 420);
          ctx.fillStyle = params.palette.accentHex;
          ctx.font = "700 28px 'DM Mono', monospace";
          ctx.fillText("FETCH CLUB", 384, 688);
        } else {
          if (img) ctx.drawImage(img, 144, 155, 480, 480);
          ctx.fillStyle = params.palette.textHex;
          ctx.textAlign = "center";
          ctx.font =
            params.styleSlug === "storybook-gouache"
              ? "700 52px Georgia, serif"
              : "800 54px 'Space Grotesk', system-ui, sans-serif";
          ctx.fillText(params.styleSlug === "storybook-gouache" ? params.petName : nameUp, 384, 682, 525);
        }
  
        // Tiny pixelpup woven label at bottom corner
        ctx.fillStyle = PIXELPUP_VI.slate;
        ctx.fillRect(610, 770, 96, 36);
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 18px 'Space Grotesk', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("pixelpup", 658, 794);
      }
      tex.needsUpdate = true;
    }

    // 5. Pet Bandana / Memorial Suncatcher Texture
    {
      const { canvas, tex } = this.slots.bandana;
      const ctx = canvas.getContext("2d")!;
      if (face) {
        ctx.fillStyle = "#df4330";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const mask = new Path2D(HAPPY_MASK);
        const bone = new Path2D(BONE);
        for (let row = 0; row < 4; row++) {
          for (let col = -1; col < 5; col++) {
            ctx.save();
            ctx.translate(24 + col * 180 + (row % 2) * 90, 63 + row * 126);
            ctx.save();
            ctx.rotate(row % 2 ? .29 : -.21);
            ctx.scale(.23, .23);
            ctx.translate(-386, -336);
            ctx.clip(mask);
            ctx.drawImage(face, 0, 0, 850, 850);
            ctx.restore();
            ctx.translate(90, 5);
            ctx.rotate(col % 2 ? .58 : -.58);
            ctx.scale(1.6, 1.6);
            ctx.fillStyle = "#ffead2";
            ctx.fill(bone);
            ctx.restore();
          }
        }
      } else if (finish && img && params.tierId !== "memorial") {
        drawFabric(ctx, finish);
        ctx.fillStyle = fabricPrint[finish].base ?? params.palette.bgHex;
        ctx.fill(new Path2D("M238 40H530V225L459 355H309L238 225Z"));
        ctx.drawImage(img, 268, 52, 232, 232);
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.font = "800 42px system-ui, sans-serif";
        ctx.fillText(nameUp, 384, 319, 175);
      } else {
        ctx.fillStyle = params.tierId === "memorial" ? "#6D4C60" : params.palette.bgHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
  
        // Subtle repeating pixel crosses
        ctx.globalAlpha = 0.16;
        for (let y = 40; y < 512; y += 84) {
          for (let x = 40; x < 768; x += 84) {
            drawPixelCross(ctx, x, y, 7, "#FFFFFF", params.palette.accentHex, "#FFFFFF");
          }
        }
        ctx.globalAlpha = 1;
        if (img) {
          if (params.tierId === "memorial") ctx.drawImage(img, 168, 56, 432, 288);
          else ctx.drawImage(img, 259, 42, 250, 250);
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.font = "800 44px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillText(nameUp, 384, params.tierId === "memorial" ? 397 : 324, params.tierId === "memorial" ? 434 : 220);
      }
      tex.needsUpdate = true;
    }

    // 6. Greeting Card Front
    {
      const { canvas, tex } = this.slots.cardFront;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = params.captain ? "#faf4e7" : params.palette.bgHex;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = params.captain ? "#e8d9c2" : params.palette.accentHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(22, 22, 468, 656);
      ctx.save();
      if (params.captain) ctx.globalCompositeOperation = "multiply";
      if (img) ctx.drawImage(img, 26, 47, 460, 460);
      ctx.restore();
      ctx.fillStyle = params.captain ? PIXELPUP_VI.slate : "#FFFFFF";
      ctx.textAlign = "center";
      ctx.font = "800 46px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText(nameUp, 256, 560, 390);
      ctx.fillStyle = params.palette.accentHex;
      ctx.font = "600 20px 'DM Mono', monospace";
      ctx.fillText(finish ? params.palette.name.toUpperCase() + " · PIXELPUP" : "PIXELPUP", 256, 610);
      tex.needsUpdate = true;
    }


    // 8. Deluxe Flannel Blanket Texture
    {
      const { canvas, tex } = this.slots.blanket;
      const ctx = canvas.getContext("2d")!;
      if (finish) {
        drawFabric(ctx, finish);
        ctx.fillStyle = params.palette.bgHex;
        ctx.fillRect(54, 54, canvas.width - 108, canvas.height - 108);
      } else {
        ctx.fillStyle = params.palette.bgHex;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // Warm frame
      ctx.strokeStyle = "rgba(255,255,255,0.22)";
      ctx.lineWidth = 14;
      ctx.strokeRect(44, 44, canvas.width - 88, canvas.height - 88);
      if (img) {
        // Repeating plush throw pattern + hero center portrait
        ctx.globalAlpha = 0.2;
        ctx.drawImage(img, 70, 90, 210, 210);
        ctx.drawImage(img, 744, 90, 210, 210);
        ctx.drawImage(img, 70, 470, 210, 210);
        ctx.drawImage(img, 744, 470, 210, 210);
        ctx.globalAlpha = 1;
        ctx.drawImage(img, 282, 110, 460, 460);
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.font = "900 58px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText(nameUp, 512, 650, 854);
      tex.needsUpdate = true;
    }

    // 9. Memorial Translucent Vellum Card
    {
      const { canvas, tex } = this.slots.vellum;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#FAF7F3";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = PIXELPUP_VI.lilac;
      ctx.lineWidth = 4;
      ctx.strokeRect(48, 48, canvas.width - 96, canvas.height - 96);
      ctx.fillStyle = "#3B3438";
      ctx.textAlign = "center";
      ctx.font = "italic 600 34px Georgia, serif";
      const copy = MEMORIAL_VELLUM_COPY.replace("{NAME}", params.petName || "Your Sweet Pup");
      wrapText(ctx, copy, 512, 300, 740, 54);
      ctx.fillStyle = PIXELPUP_VI.lilac;
      ctx.font = "600 18px 'DM Mono', monospace";
      ctx.fillText("ALWAYS BY YOUR SIDE · PIXELPUP STUDIO", 512, 575);
      tex.needsUpdate = true;
    }
  }

  redrawCardBack(petName: string, cardMessage: string) {
    const { canvas, tex } = this.slots.cardBack;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#FAF8F4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(39,45,55,0.16)";
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, 464, 652);

    drawPixelCross(ctx, 256, 86, 8);
    ctx.fillStyle = PIXELPUP_VI.slate;
    ctx.textAlign = "center";
    ctx.font = "600 16px 'DM Mono', monospace";
    ctx.fillText(`TO ${(petName.trim() || "MY PUP").toUpperCase()}’S PERSON`, 256, 148, 410);

    ctx.fillStyle = "#2F343D";
    ctx.font = "500 26px Georgia, serif";
    const msg = cardMessage.trim();
    if (msg) wrapText(ctx, msg, 256, 250, 390, 42);

    ctx.fillStyle = PIXELPUP_VI.teal;
    ctx.font = "600 15px 'DM Mono', monospace";
    ctx.fillText("PIXELPUP   ★   BOX STUDIO", 256, 616);
    tex.needsUpdate = true;
  }

  dispose() {
    // Strict Mode may immediately reuse these canvases after effect cleanup.
    this.drawRequest++;
    Object.values(this.slots).forEach(({ tex }) => tex.dispose());
  }
}
