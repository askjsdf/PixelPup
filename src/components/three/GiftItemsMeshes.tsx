"use client";

import React, { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { easing } from "maath";
import * as THREE from "three";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import { CAPTAIN_CURVES, CAPTAIN_START, PRINT_COVERAGE } from "@/lib/captainShape";
import {
  BoxTierId,
  GiftItemId,
  UnboxingPhase,
} from "@/types/studio";
import { GIFT_ITEMS_META, PIXELPUP_VI, TIER_SPECS } from "@/lib/brandData";
import { BoxTextureBundle } from "@/lib/texturePool";

interface GiftItemsMeshesProps {
  captain: boolean;
  handleColor?: string;
  textures: BoxTextureBundle;
  tierId: BoxTierId;
  phase: UnboxingPhase;
  inspectedItem: GiftItemId | null;
  cardFlipped: boolean;
  onSelectItem: (id: GiftItemId) => void;
}

// Map both products to the original illustration coordinates. The acrylic charm
// uses a flat extrusion, whereas the pillow has soft bevels and a stuffed center.
function captainGeometry(plush: boolean) {
  const shape = new THREE.Shape();
  const size = 1.21;
  const x = (n: number) => (n - 512) * size / 1536;
  const y = (n: number) => (768 - n) * size / 1536;
  shape.moveTo(x(CAPTAIN_START[0]), y(CAPTAIN_START[1]));
  for (const [a,b,c,d,e,f] of CAPTAIN_CURVES) {
    shape.bezierCurveTo(x(a),y(b),x(c),y(d),x(e),y(f));
  }
  const depth = plush ? 0.11 : 0.072;
  const blank = new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments: 8, bevelSegments: plush ? 7 : 3,
    bevelThickness: plush ? 0.065 : 0.012, bevelSize: plush ? 0.025 : 0.012,
  });
  blank.translate(0,0,-depth/2);
  const geometry = plush ? new TessellateModifier(0.105, 6).modify(blank) : blank;
  if (plush) blank.dispose();
  const {position, uv} = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / size;
    const v = position.getY(i) / size;
    uv.setXY(i, .5 + u * PRINT_COVERAGE, .5 + v * PRINT_COVERAGE);
    if (plush) {
      const fullness = Math.max(0, 1 - (u * u * 7 + v * v * 3.5));
      position.setZ(i, position.getZ(i) * (1 + .54 * fullness));
    }
  }
  if (plush) geometry.computeVertexNormals();
  return geometry;
}

// The photo preview uses a neutral shape when the outline is unknown.
function useShapedPillowGeometry(captain: boolean) {
  return useMemo(() => {
    if (captain) return captainGeometry(true);
    const shape = new THREE.Shape();
    // Expressive rounded dog-head silhouette with ear lobes
    shape.moveTo(0, -0.44);
    shape.bezierCurveTo(0.36, -0.44, 0.48, -0.14, 0.44, 0.12);
    // Right ear
    shape.bezierCurveTo(0.56, 0.34, 0.42, 0.56, 0.22, 0.48);
    // Top crown
    shape.bezierCurveTo(0.1, 0.45, -0.1, 0.45, -0.22, 0.48);
    // Left ear
    shape.bezierCurveTo(-0.42, 0.56, -0.56, 0.34, -0.44, 0.12);
    shape.bezierCurveTo(-0.48, -0.14, -0.36, -0.44, 0, -0.44);

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 5,
      curveSegments: 24,
    });
    geo.center();

    // Cosine dome puff displacement + normalized front/back UVs so artwork maps cleanly!
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const rNorm = Math.min(1, Math.hypot(x / 0.55, y / 0.56));
      const puff = Math.cos(rNorm * Math.PI * 0.5) * 0.12;
      pos.setZ(i, z + (z >= 0 ? puff : -puff));
      uv.setXY(i, x / 1.05 + 0.5, y / 1.08 + 0.5);
    }
    geo.computeVertexNormals();
    return geo;
  }, [captain]);
}

// Triangular tie-on bandana geometry with gentle draped cloth wave
function useBandanaGeometry() {
  return useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.56, 0.28);
    shape.quadraticCurveTo(0, 0.34, 0.56, 0.28);
    shape.lineTo(0.05, -0.42);
    shape.quadraticCurveTo(0, -0.46, -0.05, -0.42);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    geo.center();
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const wave = Math.sin(x * 4.5) * 0.024 + Math.cos(y * 3.2) * 0.015;
      pos.setZ(i, z + wave);
      uv.setXY(i, x / 1.15 + 0.5, y / 0.8 + 0.55);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);
}

// Curved tote bag handle tube
function useToteHandleGeometry() {
  return useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.45, 0),
      new THREE.Vector3(-0.18, 0.78, 0),
      new THREE.Vector3(0, 0.86, 0),
      new THREE.Vector3(0.18, 0.78, 0),
      new THREE.Vector3(0.22, 0.45, 0),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.026, 8, false);
  }, []);
}

interface ItemWrapperProps {
  id: GiftItemId;
  packedPos: [number, number, number];
  packedRot: [number, number, number];
  spreadPos: [number, number, number];
  spreadRot: [number, number, number];
  inspectScale: number;
  phase: UnboxingPhase;
  inspectedItem: GiftItemId | null;
  extraSpinY?: number;
  onSelect: (id: GiftItemId) => void;
  children: React.ReactNode;
}

function InteractiveItemSlot({
  id,
  packedPos,
  packedRot,
  spreadPos,
  spreadRot,
  inspectScale,
  phase,
  inspectedItem,
  extraSpinY = 0,
  onSelect,
  children,
}: ItemWrapperProps) {
  const ref = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  const isClosed = phase === "closed";
  const isThisInspected = phase === "inspecting" && inspectedItem === id;
  const isOtherInspected = phase === "inspecting" && inspectedItem !== id;

  useFrame((state, delta) => {
    if (!ref.current) return;
    const dt = Math.min(delta, 0.05);

    let targetPos: [number, number, number] = packedPos;
    let targetRot: [number, number, number] = packedRot;
    let targetScale = 1;

    if (isThisInspected) {
      const floatY = Math.sin(state.clock.elapsedTime * 1.8) * 0.04;
      targetPos = [0, 0.95 + floatY, 0.35];
      targetRot = [id === "blanket" ? 1.24 : -0.08, extraSpinY, 0];
      targetScale = inspectScale;
    } else if (isOtherInspected) {
      targetPos = [packedPos[0], packedPos[1] - 0.55, packedPos[2] - 0.65];
      targetRot = packedRot;
      targetScale = 0.002;
    } else if (!isClosed) {
      const lift = hovered ? 0.14 : 0;
      targetPos = [spreadPos[0], spreadPos[1] + lift, spreadPos[2]];
      targetRot = spreadRot;
      targetScale = hovered ? 1.07 : 1.0;
    }

    easing.damp3(ref.current.position, targetPos, 0.22, dt);
    easing.dampE(ref.current.rotation, targetRot, 0.24, dt);
    easing.damp3(ref.current.scale, [targetScale, targetScale, targetScale], 0.2, dt);
  });

  const meta = GIFT_ITEMS_META[id];

  return (
    <group
      ref={ref}
      position={packedPos}
      rotation={packedRot}
      onClick={(e) => {
        if (isClosed || isOtherInspected || e.delta > 5) return;
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerOver={(e) => {
        if (isClosed || isOtherInspected) return;
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = "auto";
      }}
    >
      {children}
      {!isClosed && hovered && !isThisInspected && !isOtherInspected && (
        <Html position={[0, 0.56, 0]} center distanceFactor={6} zIndexRange={[2, 1]} style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded-full bg-[#272D37] px-3 py-1 text-xs font-semibold text-white shadow-md">
            {meta.shortLabel} · Inspect 360°
          </div>
        </Html>
      )}
    </group>
  );
}

export function GiftItemsMeshes({
  captain,
  handleColor = captain ? "#104653" : PIXELPUP_VI.coral,
  textures,
  tierId,
  phase,
  inspectedItem,
  cardFlipped,
  onSelectItem,
}: GiftItemsMeshesProps) {
  const pillowGeo = useShapedPillowGeometry(captain);
  const charmGeo = useMemo(() => captain ? captainGeometry(false) : null, [captain]);
  const bandanaGeo = useBandanaGeometry();
  const toteHandleGeo = useToteHandleGeometry();

  const activeItems = TIER_SPECS[tierId].itemIds;
  const hasBlanket = activeItems.includes("blanket");
  const hasBandana = activeItems.includes("bandana");
  const hasSuncatcher = activeItems.includes("suncatcher");

  return (
    <group>
      {/* 1. Contour Shaped Plush Pillow */}
      <InteractiveItemSlot
        id="pillow"
        packedPos={[-0.68, 0.22, 0.08]}
        packedRot={[-Math.PI / 2, 0, 0.08]}
        spreadPos={[-0.72, 1.01, 0.14]}
        spreadRot={[-0.55, 0.22, 0.04]}
        inspectScale={captain ? 1.39 : 1.55}
        phase={phase}
        inspectedItem={inspectedItem}
        onSelect={onSelectItem}
      >
        <mesh geometry={pillowGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            map={textures.pillow}
            roughness={0.88}
            sheen={0.55}
            sheenRoughness={0.75}
            sheenColor="#FFFFFF"
            bumpMap={textures.fabricBump}
            bumpScale={0.012}
          />
        </mesh>
      </InteractiveItemSlot>

      {/* 2. Official pixelpup Contrast-Handle 10oz Canvas Tote Bag */}
      <InteractiveItemSlot
        id="tote"
        packedPos={[0.65, 0.18, 0.02]}
        packedRot={[-Math.PI / 2, 0, -0.05]}
        spreadPos={[0.82, 0.86, 0.08]}
        spreadRot={[-0.48, -0.25, -0.04]}
        inspectScale={1.4}
        phase={phase}
        inspectedItem={inspectedItem}
        onSelect={onSelectItem}
      >
        <group>
          {/* Tote Body */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.98, 0.08]} />
            <meshStandardMaterial
              color="#F5F0E6"
              roughness={0.9}
              bumpMap={textures.fabricBump}
              bumpScale={0.015}
            />
          </mesh>
          {/* Front Printed Canvas Face */}
          <mesh position={[0, 0, 0.043]}>
            <planeGeometry args={[0.86, 0.96]} />
            <meshStandardMaterial
              map={textures.tote}
              roughness={0.86}
              bumpMap={textures.fabricBump}
              bumpScale={0.01}
            />
          </mesh>
          {/* Back clean canvas with official coral accent stitch */}
          <mesh position={[0, 0, -0.043]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.86, 0.96]} />
            <meshStandardMaterial color="#EFE9DC" roughness={0.92} />
          </mesh>
          {/* Contrast canvas handles */}
          <mesh geometry={toteHandleGeo} position={[0, 0.02, 0.025]} castShadow>
            <meshStandardMaterial color={handleColor} roughness={0.82} />
          </mesh>
          <mesh geometry={toteHandleGeo} position={[0, 0.02, -0.025]} castShadow>
            <meshStandardMaterial color={handleColor} roughness={0.82} />
          </mesh>
        </group>
      </InteractiveItemSlot>

      {/* 3A. Tie-On Pet Bandana (Core & Deluxe) */}
      {hasBandana && (
        <InteractiveItemSlot
          id="bandana"
          packedPos={[-0.02, 0.24, 0.48]}
          packedRot={[-Math.PI / 2, 0, 0]}
          spreadPos={[-0.02, 0.76, 0.83]}
          spreadRot={[-0.65, 0, 0]}
          inspectScale={1.45}
          phase={phase}
          inspectedItem={inspectedItem}
          onSelect={onSelectItem}
        >
          <mesh geometry={bandanaGeo} castShadow receiveShadow>
            <meshPhysicalMaterial
              map={textures.bandana}
              roughness={0.84}
              sheen={0.35}
              sheenColor="#FFFFFF"
              bumpMap={textures.fabricBump}
              bumpScale={0.012}
            />
          </mesh>
        </InteractiveItemSlot>
      )}

      {/* 3B. Stained-Glass Acrylic Window Suncatcher (Memorial Exclusive!) */}
      {hasSuncatcher && (
        <InteractiveItemSlot
          id="suncatcher"
          packedPos={[-0.02, 0.26, 0.44]}
          packedRot={[-Math.PI / 2, 0, 0]}
          spreadPos={[-0.02, 0.84, 0.75]}
          spreadRot={[-0.25, 0.1, 0]}
          inspectScale={1.55}
          phase={phase}
          inspectedItem={inspectedItem}
          onSelect={onSelectItem}
        >
          <group rotation={[Math.PI / 2, 0, 0]}>
            {/* 5mm Optical Acrylic Arch */}
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[0.42, 0.42, 0.06, 36]} />
              <meshPhysicalMaterial
                color="#FBF6FA"
                roughness={0.08}
                metalness={0.05}
                clearcoat={1}
                clearcoatRoughness={0.06}
                transparent
                opacity={0.78}
              />
            </mesh>
            {/* Front & Back Artwork Layer */}
            <mesh position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.37, 36]} />
              <meshStandardMaterial map={textures.bandana} roughness={0.25} />
            </mesh>
            <mesh position={[0, -0.032, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.37, 36]} />
              <meshStandardMaterial map={textures.bandana} roughness={0.25} />
            </mesh>
            {/* Beechwood Keepsake Stand Base */}
            <mesh position={[0, 0, 0.44]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <boxGeometry args={[0.56, 0.12, 0.12]} />
              <meshStandardMaterial color="#D4B08C" roughness={0.74} />
            </mesh>
          </group>
        </InteractiveItemSlot>
      )}

      {/* 4. Double-Sided Crystal Acrylic Bag Charm Keychain */}
      <InteractiveItemSlot
        id="keychain"
        packedPos={[0.82, 0.3, 0.58]}
        packedRot={[-Math.PI / 2, 0, 0.35]}
        spreadPos={[1.16, 0.76, 1.03]}
        spreadRot={[-0.35, -0.35, 0.15]}
        inspectScale={2.2}
        phase={phase}
        inspectedItem={inspectedItem}
        onSelect={onSelectItem}
      >
        {charmGeo ? (
          <group>
            <mesh geometry={charmGeo} scale={0.414} castShadow>
              <meshPhysicalMaterial color="#a7dadc" transparent opacity={0.6} roughness={0.12} clearcoat={1}/>
            </mesh>
            <mesh geometry={charmGeo} scale={[0.375, 0.375, 0.44]}>
              <meshPhysicalMaterial map={textures.pillow} roughness={0.2} clearcoat={1}/>
            </mesh>
            <mesh position={[-0.045, 0.307, 0]} castShadow>
              <torusGeometry args={[0.071, 0.012, 12, 32]} />
              <meshStandardMaterial color="#f1e8cf" metalness={0.78} roughness={0.2}/>
            </mesh>
            <mesh position={[-0.045, 0.236, 0]} rotation={[0, 0.86, 0]}>
              <torusGeometry args={[0.032, 0.009, 10, 20]}/>
              <meshStandardMaterial color="#eddfbc" metalness={0.78} roughness={0.2}/>
            </mesh>
          </group>
        ) : <group>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.24, 0.24, 0.045, 32]} />
            <meshPhysicalMaterial
              color="#FFFFFF"
              roughness={0.06}
              clearcoat={1}
              clearcoatRoughness={0.05}
              transparent
              opacity={0.75}
            />
          </mesh>
          <mesh position={[0, 0, 0.024]}>
            <circleGeometry args={[0.21, 32]} />
            <meshStandardMaterial map={textures.pillow} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0, -0.024]} rotation={[0, Math.PI, 0]}>
            <circleGeometry args={[0.21, 32]} />
            <meshStandardMaterial map={textures.pillow} roughness={0.2} />
          </mesh>
          {/* Gold Clasp Ring */}
          <mesh position={[0, 0.3, 0]} castShadow>
            <torusGeometry args={[0.075, 0.018, 12, 24]} />
            <meshStandardMaterial color="#D4A64A" metalness={0.85} roughness={0.22} />
          </mesh>
        </group>}
      </InteractiveItemSlot>

      {/* 5. Double-Sided Keepsake Card & Stickers (Flippable to read custom message!) */}
      <InteractiveItemSlot
        id="card"
        packedPos={[-0.78, 0.32, 0.58]}
        packedRot={[-Math.PI / 2, 0, -0.25]}
        spreadPos={[-1.1, 0.8, 1.02]}
        spreadRot={[-0.3, 0.35, -0.05]}
        inspectScale={1.75}
        extraSpinY={cardFlipped ? Math.PI : 0}
        phase={phase}
        inspectedItem={inspectedItem}
        onSelect={onSelectItem}
      >
        <group>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.56, 0.76, 0.022]} />
            <meshStandardMaterial color="#FAF8F4" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0, 0.013]}>
            <planeGeometry args={[0.55, 0.75]} />
            <meshStandardMaterial map={textures.cardFront} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0, -0.013]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[0.55, 0.75]} />
            <meshStandardMaterial map={textures.cardBack} roughness={0.82} />
          </mesh>
        </group>
      </InteractiveItemSlot>

      {/* 6. Deluxe Exclusive: 40x50" Plush Flannel Blanket tied with pixelpup belly band */}
      {hasBlanket && (
        <InteractiveItemSlot
          id="blanket"
          packedPos={[0, 0.2, -0.45]}
          packedRot={[0, 0, 0]}
          spreadPos={[0, 0.62, -0.48]}
          spreadRot={[0.22, 0, 0]}
          inspectScale={1.25}
          phase={phase}
          inspectedItem={inspectedItem}
          onSelect={onSelectItem}
        >
          <group>
            {/* Folded plush blanket block */}
            <mesh castShadow receiveShadow>
              <boxGeometry args={[1.32, 0.28, 0.82]} />
              <meshPhysicalMaterial
                map={textures.blanket}
                roughness={0.92}
                sheen={0.75}
                sheenRoughness={0.7}
                sheenColor="#FFFFFF"
                bumpMap={textures.fabricBump}
                bumpScale={0.018}
              />
            </mesh>
            {/* Signature pixelpup Coral/Teal ribbon wrap */}
            <mesh position={[0, 0, 0]}>
              <boxGeometry args={[0.16, 0.295, 0.835]} />
              <meshStandardMaterial color={PIXELPUP_VI.coral} roughness={0.55} />
            </mesh>
          </group>
        </InteractiveItemSlot>
      )}
    </group>
  );
}
