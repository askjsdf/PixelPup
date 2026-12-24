"use client";

import { Component, useEffect, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useStudioStore } from "@/store/useStudioStore";
import { BOX_COLORS, GIFT_ITEMS_META, TIER_SPECS } from "@/lib/brandData";
import type { GiftItemId } from "@/types/studio";
import { CAPTAIN_SEAM, HAPPY_MASK, BONE } from "@/lib/captainShape";
import { fabricPrint, printFinish, printPalette } from "@/lib/studioPrint";
import { artUrl, getLook } from "@/lib/looks";
import { PixelPupLogo } from "../PixelPupLogo";
import s from "@/app/studio/studio.module.css";

// A fully local paper cutout preview also works while loading or without WebGL.
function GiftIllustration() {
  const { inspectedItem, tierId, currentAsset, activePaletteId, boxColor, petProfile, unboxingPhase, cardFlipped, openBox3D, inspectItem } = useStudioStore();
  const pack = BOX_COLORS[boxColor];
  const name = petProfile.petName.trim() || "My Pup";
  const dedication = (tierId === "memorial" ? "For " : "Starring ") + name;
  const finish = printFinish(currentAsset?.paletteId ?? activePaletteId);
  const palette = printPalette(currentAsset?.paletteId ?? activePaletteId);
  const look = petProfile.lookId && getLook(petProfile.lookId);
  const demoStyle = finish ?? look?.style;
  const photo = currentAsset?.transparentArtworkUrl || petProfile.uploadedImageUrl
    || (demoStyle ? artUrl(look?.id ?? "captain", demoStyle) : "/captain/portrait.webp");
  const captain = petProfile.isDemoPet && petProfile.breedId === "border-collie" && !finish;
  const ink = "#272d37", paper = "#fffaf0";
  const ground = finish ? palette.bgHex : ink;
  const fabricBase = finish ? fabricPrint[finish].base ?? ground : ground;
  const tote = currentAsset?.toteLayout ?? {left:.22, top:.2, size:.56, nameY:.89};
  const accent = finish ? palette.accentHex : "#db4b3d";
  const portrait = (size: number, y = 0) => (
    <image href={photo} width={size} height={size} x={-size / 2} y={y - size / 2} preserveAspectRatio="xMidYMid meet" />
  );
  const text = (y: number, width: number, color = ink) => (
    <text y={y} textAnchor="middle" fill={color} fontSize={Math.min(24, width / Math.max(1, name.length * 0.72))}
      fontWeight="900">{name.toUpperCase()}</text>
  );
  const silhouette = (acrylic: boolean) => (
    <g transform={acrylic ? "translate(0 19) scale(.138)" : "scale(.156)"}>
      <g transform="translate(-512 -768)">
        <path d={CAPTAIN_SEAM} fill={paper} stroke={acrylic ? "#67999d" : ink} strokeWidth={acrylic ? 102 : 14}/>
        {acrylic && <path d={CAPTAIN_SEAM} fill="none" stroke="#d5f0ed" strokeWidth="85"/>}
        <path d={CAPTAIN_SEAM} fill={paper} stroke={acrylic ? "#729799" : "#c1a686"} strokeWidth="8" strokeDasharray={acrylic ? undefined : "17 12"}/>
        <image href="/captain/portrait.webp" width={1024} height={1536} style={{mixBlendMode: "multiply"}}/>
      </g>
    </g>
  );
  const pieces: Record<GiftItemId, ReactNode> = {
    tote: <>
      <path d="M-61 -66 C-62 -196 62 -196 61 -66" fill="none" stroke={captain ? "#104653" : ground} strokeWidth="14"/>
      <path d="M-108 -97 H108 L103 125 Q0 131 -103 125Z" fill={finish ? "#f5f0e6" : "#f3e9d6"} stroke={ink} strokeWidth="3"/>
      <path d="M-105 -81 H105 M-102 108 H102" fill="none" stroke="#ad9374" strokeDasharray="5 3"/>
      {finish ? <>
        <image href={photo} x={(tote.left - .5) * 210} y={-97 + tote.top * 210} width={tote.size * 210} height={tote.size * 210}/>
        {text(-97 + tote.nameY * 210, 164, ground)}
      </> : <>
        {!captain && <rect width="156" height="166" x="-78" y="-69" rx="9" fill={ground}/>}
        {captain ? <g style={{mixBlendMode:"multiply"}}>{portrait(153, -4)}</g> : portrait(128, -2)}
        {text(captain ? 95 : 84, 142, captain ? ink : paper)}
      </>}
    </>,
    pillow: captain ? silhouette(false) : <>
      <path d="M-111 -31 C-150 -143 -69 -123 -45 -106 Q-6 -113 40 -105 C106 -142 133 -85 110 -27 Q129 115 0 119 Q-131 117 -111 -31Z"
        fill={paper} stroke={ink} strokeWidth="3"/>
      <path d="M-103 -28 C-137 -134 -71 -111 -44 -97 Q-6 -104 40 -96 C94 -132 127 -89 101 -26 Q120 106 0 110 Q-121 109 -103 -28Z"
        fill="#f5efe4" stroke="#c2af96" strokeWidth="2" strokeDasharray="5 4"/>
      {portrait(208)}
    </>,
    bandana: <>
      <path d="M-141 -80 Q-1 -62 141 -80 Q108 -25 10 111 Q0 125 -10 111Z" fill={captain ? "url(#captain-print)" : finish ? "url(#studio-print)" : "#db4b3d"} stroke={ink} strokeWidth="3"/>
      <path d="M-126 -69 Q0 -53 127 -69 L0 106Z" stroke={paper} strokeDasharray="5 4" fill="none"/>
      {finish && <path d="M-56 -62H56V12L28 58H-28L-56 12Z" fill={fabricBase}/>}
      {!captain && <>{portrait(90,-15)}{text(49, 61, paper)}</>}
    </>,
    keychain: captain ? <>
      <circle r="30" cx="-19" cy="-118" fill="none" stroke="#586364" strokeWidth="9"/>
      <circle r="30" cx="-19" cy="-118" fill="none" stroke="#efe9cf" strokeWidth="4"/>
      {silhouette(true)}
      <ellipse cx="-20" cy="-87" rx="7" ry="16" fill="none" stroke="#67665d" strokeWidth="5"/>
    </> : <>
      <circle r="37" cy="-96" fill="none" stroke="#b7782e" strokeWidth="9"/>
      <circle r="95" cy="31" fill={paper} stroke={ink} strokeWidth="3"/>
      <circle r="87" cy="31" fill="#daeeed" stroke="#25aab8" strokeWidth="3"/>
      {portrait(157,30)}
    </>,
    suncatcher: <>
      <path d="M-88 -46 L0 -136 L88 -46" stroke={ink} strokeWidth="3" fill="none"/>
      <circle r="110" cy="11" fill="#6d4c60" stroke={ink} strokeWidth="3"/>
      <circle r="99" cy="11" stroke="#fedfac" fill="none" strokeWidth="3" strokeDasharray="7 6"/>
      {portrait(172,6)}
    </>,
    card: <>
      <rect x="-94" y="-130" width="188" height="260" rx="4" fill={cardFlipped || captain ? paper : ground} stroke={ink} strokeWidth="3"/>
      <rect x="-86" y="-122" width="172" height="244" fill="none" stroke={captain ? "#dfcfbb" : accent} strokeWidth="3"/>
      {cardFlipped ? <foreignObject x="-74" y="-108" width="148" height="216">
        <div className={s.cardBack}>{petProfile.customCardMessage.trim()}</div>
      </foreignObject> : <>{portrait(captain ? 185 : 170, -22)}{text(98, 151, captain ? ink : paper)}</>}
    </>,
    blanket: <>
      <rect x="-130" y="-101" width="260" height="207" rx="18" fill={finish ? "url(#studio-print)" : ground} stroke={ink} strokeWidth="3"/>
      <rect x="-111" y="-84" width="222" height="173" rx="9" fill={ground} stroke={paper} strokeWidth="2" strokeDasharray="5 5"/>
      {portrait(166)}
      <rect x="-99" y="-102" width="26" height="208" fill={accent}/>
    </>,
  };
  const positions: Record<GiftItemId, string> = {
    tote: "translate(219 162) rotate(-12) scale(1.04)",
    pillow: "translate(465 144) rotate(12) scale(1.03)",
    bandana: "translate(336 324) rotate(-4) scale(.9)",
    suncatcher: "translate(346 317) rotate(7) scale(.82)",
    keychain: "translate(546 315) rotate(19) scale(.66)",
    card: "translate(141 317) rotate(-8) scale(.79)",
    blanket: "translate(344 174) rotate(4) scale(.84)",
  };
  const closed = unboxingPhase === "closed";
  const title = inspectedItem ? GIFT_ITEMS_META[inspectedItem].shortLabel : TIER_SPECS[tierId].name;
  return (
    <svg viewBox="0 0 690 450" width="100%" height="100%" role="img" aria-label={name + " · " + title}
      className={s.illustration} style={{cursor: closed ? "pointer" : undefined}} onClick={closed ? openBox3D : undefined}>
      {finish && <defs>
        <pattern id="studio-print" width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill={fabricBase}/>
          <path d={fabricPrint[finish].path} fill={fabricPrint[finish].color}/>
        </pattern>
      </defs>}
      {captain && <defs>
        <clipPath id="happy-face"><path d={HAPPY_MASK}/></clipPath>
        <pattern id="captain-print" width="134" height="94" patternUnits="userSpaceOnUse" x="-33" y="-77">
          <rect width="134" height="94" fill="#df4330"/>
          {[0,1].map(i => <g key={i} transform={i ? "translate(100 70)" : "translate(33 23)"}>
            <g transform={i ? "rotate(13) scale(.09) translate(-386 -336)" : "rotate(-10) scale(.09) translate(-386 -336)"}>
              <image width="850" height="850" href="/captain/happy.webp" clipPath="url(#happy-face)"/>
            </g>
            <path d={BONE} fill="#ffeacf" transform={i ? "translate(-67 0) rotate(-32) scale(.7)" : "translate(67 0) rotate(32) scale(.7)"}/>
          </g>)}
        </pattern>
      </defs>}
      <g fill="none" stroke={ink} strokeLinecap="round" strokeLinejoin="round" strokeWidth="4">
        <path d="M53 163l-18 -5m28 -9l-21 -24m36 10l-4 -20 M622 265l19 -6m-17 23l27 5m-31 12l20 20"/>
        <path d="M591 65q12 -4 16 -25q1 20 16 26q-14 3 -17 22q-1 -18 -15 -23Z" fill="#dad667" />
      </g>
      {!inspectedItem && <g transform="translate(345 223) rotate(-3)" className={s.cutout}>
        <rect x="-236" y="-150" width="472" height="328" rx="11" fill={pack.interiorHex} stroke={ink} strokeWidth="3"/>
        <rect x="-236" y="-166" width="472" height="323" rx="9" fill={pack.hex} stroke={ink} strokeWidth="3"/>
        <rect x="132" y="-165" width="40" height="322" fill={pack.ribbonHex}/>
        {closed ? <>
          {!captain && <g transform="translate(-46 -69)">
            <circle r="74" fill={paper}/>
            {portrait(140)}
          </g>}
          <g transform={captain ? "translate(-160 -61)" : "translate(-157 19) scale(.9)"}>
            <PixelPupLogo height={60} variant="inline" theme={pack.textOnLid === "#FFFFFF" ? "dark" : "light"} className={s.printLogo}/>
          </g>
          <text x="-45" y={captain ? 65 : 115} fill={pack.textOnLid} textAnchor="middle"
            className={s.signature} style={{fontSize: Math.min(38, 290 / (dedication.length * .68))}}>{dedication}</text>
        </> : <rect x="-216" y="-145" width="432" height="280" rx="8" fill={paper}/>}
      </g>}
      {inspectedItem ? <g transform="translate(345 225) scale(1.41)" className={s.cutout}>{pieces[inspectedItem]}</g> :
        !closed && TIER_SPECS[tierId].itemIds.map((id) => (
          <g key={id} className={s.piece} transform={positions[id]} onClick={() => inspectItem(id)}>{pieces[id]}</g>
        ))}
    </svg>
  );
}

const UnboxingScene = dynamic(
  () => import("./UnboxingScene").then((m) => m.UnboxingScene),
  { ssr: false, loading: GiftIllustration }
);

class WebGLGuard extends Component<{ children: ReactNode; fallback: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.fallback(); }
  render() { return this.state.failed ? <GiftIllustration /> : this.props.children; }
}

export type PreviewMode = "paper" | "3d" | "unsupported" | "loading";

export function UnboxingStageLoader({ mode, setMode }: {
  mode: PreviewMode;
  setMode: (mode: PreviewMode) => void;
}) {
  useEffect(() => {
    if (mode !== "loading") return;
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      setMode(!gl ? "unsupported" : window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "paper" : "3d");
    } catch {
      setMode("unsupported");
    }
  }, [mode, setMode]);
  if (mode !== "3d") return <GiftIllustration />;
  return (
    <WebGLGuard fallback={() => setMode("unsupported")}>
      <UnboxingScene loading={<GiftIllustration/>}/>
    </WebGLGuard>
  );
}
