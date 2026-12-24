import { BreedId, PaletteOption, StyleSlug } from "@/types/studio";
import { artUrl, type LookId } from "./looks";
import { drawProof, fitTotePortrait, printFinish } from "./studioPrint";

function drawDogBase(
  ctx: CanvasRenderingContext2D,
  breedId: BreedId,
  styleSlug: StyleSlug,
  accentHex: string
) {
  const cx = 512;
  const cy = 540;
  const outline = styleSlug === "storybook-gouache" ? "#2E2623" : "#1C1F26";
  const strokeW = styleSlug === "modern-editorial" ? 16 : styleSlug === "varsity-vintage" ? 18 : 11;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawPath = (fn: () => void, fill: string, stroke = true) => {
    ctx.beginPath();
    fn();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.lineWidth = strokeW;
      ctx.strokeStyle = outline;
      ctx.stroke();
    }
  };

  if (breedId === "dachshund") {
    // Barnaby: Warm shaded red dachshund with velvety long floppy ears & classic side-eye
    // Neck / chest
    drawPath(() => {
      ctx.ellipse(cx, cy + 230, 175, 130, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(cx + 175, cy + 320);
      ctx.lineTo(cx - 175, cy + 320);
      ctx.closePath();
    }, "#B34F32");
    // Collar band in brand teal
    drawPath(() => {
      ctx.roundRect(cx - 135, cy + 190, 270, 44, 22);
    }, "#25AAB8");
    // Long floppy left & right velvet ears
    drawPath(() => {
      ctx.moveTo(cx - 145, cy - 155);
      ctx.bezierCurveTo(cx - 310, cy - 130, cx - 340, cy + 125, cx - 230, cy + 185);
      ctx.bezierCurveTo(cx - 150, cy + 215, cx - 125, cy + 60, cx - 135, cy - 40);
      ctx.closePath();
    }, "#6E2C1B");
    drawPath(() => {
      ctx.moveTo(cx + 145, cy - 155);
      ctx.bezierCurveTo(cx + 310, cy - 130, cx + 340, cy + 125, cx + 230, cy + 185);
      ctx.bezierCurveTo(cx + 150, cy + 215, cx + 125, cy + 60, cx + 135, cy - 40);
      ctx.closePath();
    }, "#6E2C1B");
    // Head silhouette
    drawPath(() => {
      ctx.ellipse(cx, cy - 45, 175, 195, 0, 0, Math.PI * 2);
    }, "#C95D3C");
    // Tan eyebrows (classic doxie pips)
    drawPath(() => {
      ctx.ellipse(cx - 62, cy - 110, 28, 16, -0.2, 0, Math.PI * 2);
    }, "#F2B679", false);
    drawPath(() => {
      ctx.ellipse(cx + 62, cy - 110, 28, 16, 0.2, 0, Math.PI * 2);
    }, "#F2B679", false);
    // Elongated warm muzzle
    drawPath(() => {
      ctx.ellipse(cx, cy + 68, 96, 108, 0, 0, Math.PI * 2);
    }, "#E38B5B");
    // Side-eye whites + glance pupils
    [-68, 68].forEach((dx) => {
      drawPath(() => {
        ctx.ellipse(cx + dx, cy - 48, 34, 28, 0, 0, Math.PI * 2);
      }, "#FFFFFF");
      drawPath(() => {
        ctx.arc(cx + dx + 12, cy - 48, 17, 0, Math.PI * 2);
      }, "#1C1F26", false);
      drawPath(() => {
        ctx.arc(cx + dx + 17, cy - 55, 6, 0, Math.PI * 2);
      }, "#FFFFFF", false);
    });
    // Glossy nose
    drawPath(() => {
      ctx.ellipse(cx, cy + 72, 46, 32, 0, 0, Math.PI * 2);
    }, "#1C1F26");
    drawPath(() => {
      ctx.ellipse(cx - 12, cy + 62, 12, 6, -0.25, 0, Math.PI * 2);
    }, "#FFFFFF", false);
    // Playful smirk
    ctx.beginPath();
    ctx.moveTo(cx, cy + 104);
    ctx.lineTo(cx, cy + 132);
    ctx.moveTo(cx - 42, cy + 126);
    ctx.quadraticCurveTo(cx, cy + 150, cx + 46, cy + 118);
    ctx.lineWidth = 10;
    ctx.strokeStyle = outline;
    ctx.stroke();
  } else if (breedId === "border-collie") {
    // Skye: Iconic Border Collie with asymmetric blaze, half-tipped ears, heterochromia (ice blue + amber)
    // Fluffy white ruff chest
    drawPath(() => {
      ctx.moveTo(cx - 210, cy + 315);
      ctx.quadraticCurveTo(cx - 230, cy + 160, cx - 120, cy + 130);
      ctx.lineTo(cx + 120, cy + 130);
      ctx.quadraticCurveTo(cx + 230, cy + 160, cx + 210, cy + 315);
      ctx.closePath();
    }, "#F5F3EE");
    // Coral scarf accent
    drawPath(() => {
      ctx.moveTo(cx - 135, cy + 175);
      ctx.quadraticCurveTo(cx, cy + 255, cx + 135, cy + 175);
      ctx.lineTo(cx + 95, cy + 265);
      ctx.quadraticCurveTo(cx, cy + 305, cx - 95, cy + 265);
      ctx.closePath();
    }, "#DB4B3D");
    // Left half-tipped alert ear
    drawPath(() => {
      ctx.moveTo(cx - 135, cy - 135);
      ctx.lineTo(cx - 265, cy - 295);
      ctx.quadraticCurveTo(cx - 305, cy - 180, cx - 235, cy - 75);
      ctx.closePath();
    }, "#20242C");
    // Right semi-flopped ear (asymmetric charm!)
    drawPath(() => {
      ctx.moveTo(cx + 135, cy - 135);
      ctx.lineTo(cx + 250, cy - 275);
      ctx.quadraticCurveTo(cx + 325, cy - 170, cx + 260, cy - 55);
      ctx.closePath();
    }, "#20242C");
    // Head fluffy silhouette
    drawPath(() => {
      ctx.moveTo(cx - 195, cy - 40);
      ctx.bezierCurveTo(cx - 205, cy - 220, cx + 205, cy - 220, cx + 195, cy - 40);
      ctx.bezierCurveTo(cx + 215, cy + 115, cx + 120, cy + 195, cx, cy + 195);
      ctx.bezierCurveTo(cx - 120, cy + 195, cx - 215, cy + 115, cx - 195, cy - 40);
      ctx.closePath();
    }, "#232831");
    // Asymmetric white blaze + muzzle
    drawPath(() => {
      ctx.moveTo(cx - 22, cy - 190);
      ctx.quadraticCurveTo(cx + 25, cy - 190, cx + 32, cy - 60);
      ctx.quadraticCurveTo(cx + 125, cy + 5, cx + 115, cy + 118);
      ctx.quadraticCurveTo(cx, cy + 198, cx - 115, cy + 118);
      ctx.quadraticCurveTo(cx - 128, cy + 18, cx - 35, cy - 50);
      ctx.closePath();
    }, "#FAF8F4", false);
    // Re-stroke outer head cleanly
    ctx.beginPath();
    ctx.moveTo(cx - 195, cy - 40);
    ctx.bezierCurveTo(cx - 205, cy - 220, cx + 205, cy - 220, cx + 195, cy - 40);
    ctx.bezierCurveTo(cx + 215, cy + 115, cx + 120, cy + 195, cx, cy + 195);
    ctx.bezierCurveTo(cx - 120, cy + 195, cx - 215, cy + 115, cx - 195, cy - 40);
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = outline;
    ctx.stroke();

    // Heterochromia eyes: Left ICE BLUE (#5FD3E6), Right WARM AMBER (#C67A36)
    const eyeSpecs = [
      { x: cx - 78, iris: "#5FD3E6" },
      { x: cx + 78, iris: "#C87A35" },
    ];
    eyeSpecs.forEach(({ x, iris }) => {
      drawPath(() => {
        ctx.arc(x, cy - 42, 33, 0, Math.PI * 2);
      }, "#FFFFFF");
      drawPath(() => {
        ctx.arc(x, cy - 42, 24, 0, Math.PI * 2);
      }, iris, false);
      drawPath(() => {
        ctx.arc(x, cy - 42, 13, 0, Math.PI * 2);
      }, "#15181E", false);
      drawPath(() => {
        ctx.arc(x - 8, cy - 50, 6, 0, Math.PI * 2);
      }, "#FFFFFF", false);
    });
    // Pink joyful tongue + smile
    drawPath(() => {
      ctx.ellipse(cx, cy + 138, 34, 42, 0, 0, Math.PI);
    }, "#E87A84");
    // Nose
    drawPath(() => {
      ctx.ellipse(cx, cy + 58, 44, 30, 0, 0, Math.PI * 2);
    }, "#1C1F26");
    drawPath(() => {
      ctx.ellipse(cx - 12, cy + 50, 12, 6, -0.2, 0, Math.PI * 2);
    }, "#FFFFFF", false);
    ctx.beginPath();
    ctx.moveTo(cx, cy + 88);
    ctx.lineTo(cx, cy + 112);
    ctx.moveTo(cx - 55, cy + 110);
    ctx.quadraticCurveTo(cx, cy + 148, cx + 55, cy + 110);
    ctx.lineWidth = 10;
    ctx.strokeStyle = outline;
    ctx.stroke();
  } else if (breedId === "goldendoodle") {
    // Bowie: Fluffy apricot teddy-bear curls & expressive "hooman" eyes
    drawPath(() => {
      ctx.ellipse(cx, cy + 245, 195, 135, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(cx + 195, cy + 320);
      ctx.lineTo(cx - 195, cy + 320);
      ctx.closePath();
    }, "#DFA463");
    // White tuxedo chest patch
    drawPath(() => {
      ctx.ellipse(cx, cy + 255, 76, 86, 0, 0, Math.PI * 2);
    }, "#FBF6EC", false);
    // Fluffy layered ears (scalloped cloud curls)
    const earFluffs = [
      [-235, -70, 74], [-265, 15, 72], [-240, 95, 68],
      [235, -70, 74], [265, 15, 72], [240, 95, 68],
    ];
    earFluffs.forEach(([dx, dy, r]) => {
      drawPath(() => {
        ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
      }, "#C88442");
    });
    // Fluffy teddy head clouds
    const headFluffs = [
      [0, -185, 95], [-105, -155, 88], [105, -155, 88],
      [-165, -45, 92], [165, -45, 92],
      [-145, 75, 88], [145, 75, 88],
      [0, -40, 185], [0, 75, 135],
    ];
    // Silhouette stroke pass then fill pass for clean unified curl outline
    ctx.beginPath();
    headFluffs.forEach(([dx, dy, r]) => {
      ctx.moveTo(cx + dx + r, cy + dy);
      ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
    });
    ctx.lineWidth = strokeW * 1.9;
    ctx.strokeStyle = outline;
    ctx.stroke();
    ctx.fillStyle = "#E8B06F";
    ctx.fill();
    // Lighter honey muzzle puff
    drawPath(() => {
      ctx.ellipse(cx, cy + 65, 118, 86, 0, 0, Math.PI * 2);
    }, "#F6D3A2");
    // Expressive dark soulful eyes
    [-72, 72].forEach((dx) => {
      drawPath(() => {
        ctx.arc(cx + dx, cy - 42, 32, 0, Math.PI * 2);
      }, "#FFFFFF");
      drawPath(() => {
        ctx.arc(cx + dx, cy - 42, 22, 0, Math.PI * 2);
      }, "#3C2415", false);
      drawPath(() => {
        ctx.arc(cx + dx - 7, cy - 50, 7, 0, Math.PI * 2);
      }, "#FFFFFF", false);
    });
    // Big teddy nose
    drawPath(() => {
      ctx.ellipse(cx, cy + 45, 48, 34, 0, 0, Math.PI * 2);
    }, "#261E1C");
    drawPath(() => {
      ctx.ellipse(cx - 14, cy + 36, 13, 6, -0.2, 0, Math.PI * 2);
    }, "#FFFFFF", false);
    ctx.beginPath();
    ctx.moveTo(cx, cy + 79);
    ctx.lineTo(cx, cy + 104);
    ctx.moveTo(cx - 46, cy + 104);
    ctx.quadraticCurveTo(cx, cy + 136, cx + 46, cy + 104);
    ctx.lineWidth = 10;
    ctx.strokeStyle = outline;
    ctx.stroke();
  } else if (breedId === "corgi") {
    // Mochi: Giant radar ears, marshmallow white ruff, foxy grin
    drawPath(() => {
      ctx.ellipse(cx, cy + 225, 200, 145, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(cx + 200, cy + 320);
      ctx.lineTo(cx - 200, cy + 320);
      ctx.closePath();
    }, "#FAF7F2");
    // Huge upright radar ears
    drawPath(() => {
      ctx.moveTo(cx - 135, cy - 110);
      ctx.quadraticCurveTo(cx - 260, cy - 355, cx - 100, cy - 320);
      ctx.quadraticCurveTo(cx - 45, cy - 230, cx - 55, cy - 145);
      ctx.closePath();
    }, "#D9823B");
    drawPath(() => {
      ctx.moveTo(cx - 125, cy - 145);
      ctx.quadraticCurveTo(cx - 205, cy - 295, cx - 110, cy - 275);
      ctx.closePath();
    }, "#F5C2B8", false);
    drawPath(() => {
      ctx.moveTo(cx + 135, cy - 110);
      ctx.quadraticCurveTo(cx + 260, cy - 355, cx + 100, cy - 320);
      ctx.quadraticCurveTo(cx + 45, cy - 230, cx + 55, cy - 145);
      ctx.closePath();
    }, "#D9823B");
    drawPath(() => {
      ctx.moveTo(cx + 125, cy - 145);
      ctx.quadraticCurveTo(cx + 205, cy - 295, cx + 110, cy - 275);
      ctx.closePath();
    }, "#F5C2B8", false);
    // Corgi fox head
    drawPath(() => {
      ctx.ellipse(cx, cy - 15, 198, 175, 0, 0, Math.PI * 2);
    }, "#E39045");
    // White forehead stripe + cheeks
    drawPath(() => {
      ctx.moveTo(cx - 26, cy - 175);
      ctx.lineTo(cx + 26, cy - 175);
      ctx.lineTo(cx + 38, cy - 35);
      ctx.quadraticCurveTo(cx + 170, cy - 5, cx + 165, cy + 95);
      ctx.quadraticCurveTo(cx, cy + 175, cx - 165, cy + 95);
      ctx.quadraticCurveTo(cx - 170, cy - 5, cx - 38, cy - 35);
      ctx.closePath();
    }, "#FAF7F2", false);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 15, 198, 175, 0, 0, Math.PI * 2);
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = outline;
    ctx.stroke();
    // Bright eyes
    [-76, 76].forEach((dx) => {
      drawPath(() => {
        ctx.arc(cx + dx, cy - 35, 28, 0, Math.PI * 2);
      }, "#1C1F26");
      drawPath(() => {
        ctx.arc(cx + dx - 8, cy - 43, 8, 0, Math.PI * 2);
      }, "#FFFFFF", false);
    });
    // Nose + huge happy corgi grin & tongue
    drawPath(() => {
      ctx.ellipse(cx, cy + 108, 36, 44, 0, 0, Math.PI);
    }, "#EC7A86");
    drawPath(() => {
      ctx.ellipse(cx, cy + 44, 42, 28, 0, 0, Math.PI * 2);
    }, "#1C1F26");
    ctx.beginPath();
    ctx.moveTo(cx - 64, cy + 88);
    ctx.quadraticCurveTo(cx, cy + 135, cx + 64, cy + 88);
    ctx.lineWidth = 10;
    ctx.strokeStyle = outline;
    ctx.stroke();
  } else {
    // Archie (Westie) & Other: Snowy chrysanthemum face with warm ivory shading (never flat #FFF!)
    drawPath(() => {
      ctx.ellipse(cx, cy + 235, 175, 125, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(cx + 175, cy + 320);
      ctx.lineTo(cx - 175, cy + 320);
      ctx.closePath();
    }, "#EFEAE0");
    // Tartan/coral collar
    drawPath(() => {
      ctx.roundRect(cx - 125, cy + 185, 250, 42, 20);
    }, "#DB4B3D");
    // Sharp pointed terrier ears
    drawPath(() => {
      ctx.moveTo(cx - 125, cy - 120);
      ctx.lineTo(cx - 190, cy - 300);
      ctx.lineTo(cx - 45, cy - 170);
      ctx.closePath();
    }, "#F5F1E8");
    drawPath(() => {
      ctx.moveTo(cx + 125, cy - 120);
      ctx.lineTo(cx + 190, cy - 300);
      ctx.lineTo(cx + 45, cy - 170);
      ctx.closePath();
    }, "#F5F1E8");
    // Chrysanthemum burst head
    const petals = 14;
    ctx.beginPath();
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const px = cx + Math.cos(a) * 165;
      const py = cy - 10 + Math.sin(a) * 150;
      ctx.moveTo(px + 64, py);
      ctx.arc(px, py, 64, 0, Math.PI * 2);
    }
    ctx.lineWidth = strokeW * 1.8;
    ctx.strokeStyle = outline;
    ctx.stroke();
    ctx.fillStyle = "#F7F4EC";
    ctx.fill();
    // Warm ivory cheek shading for print contrast
    drawPath(() => {
      ctx.ellipse(cx, cy + 22, 140, 118, 0, 0, Math.PI * 2);
    }, "#EFE9DC", false);
    // Coal button eyes & glossy nose
    [-68, 68].forEach((dx) => {
      drawPath(() => {
        ctx.arc(cx + dx, cy - 36, 26, 0, Math.PI * 2);
      }, "#15181E");
      drawPath(() => {
        ctx.arc(cx + dx - 7, cy - 43, 7, 0, Math.PI * 2);
      }, "#FFFFFF", false);
    });
    drawPath(() => {
      ctx.ellipse(cx, cy + 36, 42, 30, 0, 0, Math.PI * 2);
    }, "#15181E");
    drawPath(() => {
      ctx.ellipse(cx - 11, cy + 28, 11, 5, -0.2, 0, Math.PI * 2);
    }, "#FFFFFF", false);
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy + 84);
    ctx.quadraticCurveTo(cx, cy + 114, cx + 42, cy + 84);
    ctx.lineWidth = 9;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }

  // Subtle style finishing overlay inside the dog portrait
  if (styleSlug === "storybook-gouache") {
    // Warm painterly cheek blush + soft gouache highlight halo
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.ellipse(cx - 110, cy + 25, 32, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 110, cy + 25, 32, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (styleSlug === "varsity-vintage") {
    // Crisp halftone retro shadow dots near bottom edge
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = "rgba(28, 31, 38, 0.14)";
    for (let y = 660; y < 880; y += 22) {
      for (let x = 220; x < 800; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// The gallery uses finished illustration files. Customer photo previews stay local.
export async function renderStylizedArtwork(params: {
  lookId?: LookId;
  breedId: BreedId;
  styleSlug: StyleSlug;
  palette: PaletteOption;
  uploadedImageUrl: string | null;
  petName: string;
  estYear: string;
}) {
  const size = 1024;
  const artCanvas = document.createElement("canvas");
  artCanvas.width = size;
  artCanvas.height = size;
  const ctx = artCanvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  const finish = printFinish(params.palette.id);
  if (finish && !params.uploadedImageUrl && (params.lookId || params.breedId === "border-collie")) {
    const illustration = await loadImage(artUrl(params.lookId ?? "captain", finish));
    const scale = size / Math.max(illustration.naturalWidth, illustration.naturalHeight);
    const width = illustration.naturalWidth * scale;
    const height = illustration.naturalHeight * scale;
    ctx.drawImage(illustration, (size-width)/2, (size-height)/2, width, height);
  } else if (finish && params.uploadedImageUrl) {
    drawProof(ctx, await loadImage(params.uploadedImageUrl), finish);
  } else if (params.uploadedImageUrl) {
    // Clip the photo locally without changing its aspect ratio.
    {
      const img = await loadImage(params.uploadedImageUrl);
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;

      ctx.save();
      // Shape mask per style so even raw user photos look intentional and studio-framed
      ctx.beginPath();
      if (params.styleSlug === "storybook-gouache") {
        // Organic soft-cloud medallion
        const cx = 512, cy = 512, r = 365;
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const x = cx + Math.cos(a) * (r - 20);
          const y = cy + Math.sin(a) * (r - 20);
          ctx.moveTo(x + 90, y);
          ctx.arc(x, y, 90, 0, Math.PI * 2);
        }
        ctx.arc(cx, cy, r - 18, 0, Math.PI * 2);
      } else if (params.styleSlug === "varsity-vintage") {
        // Double-ring athletic crest shield
        ctx.arc(512, 512, 370, 0, Math.PI * 2);
      } else {
        // Modern Editorial rounded arch
        ctx.roundRect(150, 110, 724, 804, [362, 362, 120, 120]);
      }
      ctx.clip();

      if (params.styleSlug === "modern-editorial") {
        ctx.filter = "contrast(1.16) saturate(1.22)";
      } else if (params.styleSlug === "storybook-gouache") {
        ctx.filter = "contrast(1.06) saturate(1.18) sepia(0.14) brightness(1.04)";
      } else {
        ctx.filter = "contrast(1.24) saturate(1.12) sepia(0.18)";
      }
      ctx.drawImage(img, sx, sy, minSide, minSide, 72, 72, 880, 880);
      ctx.filter = "none";
      ctx.restore();

      // Crisp designer border around cutout
      ctx.save();
      ctx.lineWidth = params.styleSlug === "varsity-vintage" ? 24 : 18;
      ctx.strokeStyle = params.styleSlug === "varsity-vintage" ? params.palette.accentHex : "#272D37";
      ctx.beginPath();
      if (params.styleSlug === "varsity-vintage") {
        ctx.arc(512, 512, 374, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 8;
        ctx.strokeStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(512, 512, 352, 0, Math.PI * 2);
        ctx.stroke();
      } else if (params.styleSlug === "modern-editorial") {
        ctx.roundRect(150, 110, 724, 804, [362, 362, 120, 120]);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (params.breedId === "border-collie") {
    const captain = await loadImage("/captain/portrait.webp");
    const scale = 978 / Math.max(captain.naturalWidth, captain.naturalHeight);
    const w = captain.naturalWidth * scale;
    const h = captain.naturalHeight * scale;
    ctx.drawImage(captain, (size - w) / 2, (size - h) / 2, w, h);
  } else {
    drawDogBase(ctx, params.breedId, params.styleSlug, params.palette.accentHex);
  }

  const toteLayout = finish ? fitTotePortrait(ctx) : undefined;
  const transparentArtworkUrl = artCanvas.toDataURL("image/png");

  // Framed poster preview (used for phone wallpaper & lock-design proof thumbnail)
  const posterCanvas = document.createElement("canvas");
  posterCanvas.width = 720;
  posterCanvas.height = 960;
  const pCtx = posterCanvas.getContext("2d")!;
  pCtx.fillStyle = params.palette.bgHex;
  pCtx.fillRect(0, 0, 720, 960);

  // Subtle pixelpup 5-square cross watermark pattern in background
  pCtx.fillStyle = "rgba(255,255,255,0.05)";
  for (let py = 60; py < 920; py += 140) {
    for (let px = 60; px < 680; px += 140) {
      const s = 12;
      pCtx.fillRect(px - s, py - s, s, s);
      pCtx.fillRect(px + s, py - s, s, s);
      pCtx.fillRect(px, py, s, s);
      pCtx.fillRect(px - s, py + s, s, s);
      pCtx.fillRect(px + s, py + s, s, s);
    }
  }

  pCtx.strokeStyle = params.palette.accentHex;
  pCtx.lineWidth = 5;
  pCtx.strokeRect(24, 24, 672, 912);
  if (params.styleSlug !== "varsity-vintage") {
    pCtx.fillStyle = params.palette.textHex;
    pCtx.textAlign = "center";
    pCtx.font = "bold 21px monospace";
    pCtx.fillText("★   P I X E L P U P   ★", 360, 105);
  }
  if (finish === "pop") {
    const paper = params.palette.accentHex;
    pCtx.fillStyle = paper;
    for (let i = 0; i < 8; i++) {
      pCtx.fillRect(28 + i * 83, 28, 42, 40);
      pCtx.fillRect(69 + i * 83, 892, 42, 40);
    }
  }
  pCtx.drawImage(artCanvas, 60, 135, 600, 600);

  // True vector typography composite (separate from artwork — $0 compute on edit)
  pCtx.textAlign = "center";
  pCtx.fillStyle = params.palette.textHex;
  const displayName = (params.petName || "My Pup").toUpperCase();
  const edition = params.palette.name.toUpperCase() + (params.uploadedImageUrl ? " FILTER" : " EDITION");
  if (params.styleSlug === "varsity-vintage") {
    pCtx.font = "900 72px 'Space Grotesk', system-ui, sans-serif";
    pCtx.fillText(displayName, 360, 120, 610);
    pCtx.fillStyle = params.palette.accentHex;
    pCtx.font = "700 28px 'DM Mono', monospace";
    pCtx.fillText(params.uploadedImageUrl ? edition : "PIXELPUP   ★   FETCH CLUB", 360, 815);
  } else if (params.styleSlug === "storybook-gouache") {
    pCtx.font = "700 58px Georgia, serif";
    pCtx.fillText(params.petName || "My Pup", 360, 810, 610);
    pCtx.fillStyle = params.palette.accentHex;
    pCtx.font = "600 22px system-ui, sans-serif";
    pCtx.fillText(edition, 360, 855);
  } else {
    pCtx.font = "800 64px 'Space Grotesk', system-ui, sans-serif";
    pCtx.fillText(displayName, 360, 810, 610);
    pCtx.fillStyle = params.palette.accentHex;
    pCtx.font = "600 24px 'DM Mono', monospace";
    pCtx.fillText(finish ? edition : "PIXELPUP STUDIO", 360, 856);
  }
  const posterPreviewUrl = posterCanvas.toDataURL("image/jpeg", 0.9);

  // Bandana Try-On composite (overlays a real triangular custom bandana right under the dog's chin!)
  const tryCanvas = document.createElement("canvas");
  tryCanvas.width = 768;
  tryCanvas.height = 768;
  const tCtx = tryCanvas.getContext("2d")!;
  tCtx.fillStyle = "#F3EFE8";
  tCtx.fillRect(0, 0, 768, 768);
  tCtx.drawImage(artCanvas, 74, 24, 620, 620);

  // Draw realistic custom-printed bandana draped around dog's neck
  tCtx.save();
  tCtx.beginPath();
  tCtx.moveTo(205, 515);
  tCtx.quadraticCurveTo(384, 548, 563, 515);
  tCtx.lineTo(396, 720);
  tCtx.quadraticCurveTo(384, 732, 372, 720);
  tCtx.closePath();
  tCtx.fillStyle = params.palette.bgHex;
  tCtx.shadowColor = "rgba(39,45,55,0.28)";
  tCtx.shadowBlur = 18;
  tCtx.shadowOffsetY = 8;
  tCtx.fill();
  tCtx.shadowColor = "transparent";
  tCtx.lineWidth = 4;
  tCtx.strokeStyle = params.palette.accentHex;
  tCtx.stroke();

  // Mini portrait + name printed onto the bandana itself
  tCtx.drawImage(artCanvas, 324, 540, 120, 120);
  tCtx.fillStyle = "#FFFFFF";
  tCtx.font = "800 22px 'Space Grotesk', system-ui, sans-serif";
  tCtx.textAlign = "center";
  tCtx.fillText(displayName, 384, 680, 140);
  tCtx.restore();

  const tryOnPreviewUrl = tryCanvas.toDataURL("image/jpeg", 0.9);

  artCanvas.width = 0;
  artCanvas.height = 0;
  posterCanvas.width = 0;
  posterCanvas.height = 0;
  tryCanvas.width = 0;
  tryCanvas.height = 0;

  return { transparentArtworkUrl, posterPreviewUrl, tryOnPreviewUrl, toteLayout };
}
