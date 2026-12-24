"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
} from "@react-three/drei";
import { easing } from "maath";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { printFinish, printPalette } from "@/lib/studioPrint";
import { BoxTexturePool } from "@/lib/texturePool";
import { useStudioStore } from "@/store/useStudioStore";
import { GiftBoxMesh } from "./GiftBoxMesh";
import { GiftItemsMeshes } from "./GiftItemsMeshes";

function CameraRig({ isInspecting, isOpen }: { isInspecting: boolean; isOpen: boolean }) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const modeKey = isInspecting ? "inspecting" : isOpen ? "open" : "closed";
  const lastModeRef = useRef<string>(modeKey);
  const transitionTimerRef = useRef<number>(1.1);

  useEffect(() => {
    if (lastModeRef.current !== modeKey) {
      lastModeRef.current = modeKey;
      transitionTimerRef.current = 1.1; // Smoothly glide camera for ~1.1s, then hand back full orbit control
    }
  }, [modeKey]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const aspect = state.size.width / state.size.height;
    const zoom = Math.min(1, aspect / (isInspecting ? 1.02 : 1.18));
    if (state.camera.zoom !== zoom) {
      state.camera.zoom = zoom;
      state.camera.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      const targetY = isInspecting ? 0.95 : isOpen ? 0.98 : 0.25;
      const targetZ = isInspecting ? 0.25 : isOpen ? -0.22 : 0;
      easing.damp3(controlsRef.current.target, [0, targetY, targetZ], 0.24, dt);
      controlsRef.current.update();
    }
    if (transitionTimerRef.current > 0) {
      transitionTimerRef.current = Math.max(0, transitionTimerRef.current - dt);
      const desiredPos: [number, number, number] = isInspecting
        ? [0, 1.38, 3.8]
        : isOpen
          ? [1.1, 3.65, 5.25]
          : [2.7, 2.55, 3.65];
      easing.damp3(state.camera.position, desiredPos, 0.26, dt);
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={2.2}
      maxDistance={7.6}
      minPolarAngle={0.2}
      maxPolarAngle={Math.PI * 0.49}
    />
  );
}

export function UnboxingScene({ loading }: { loading?: React.ReactNode }) {
  const currentAsset = useStudioStore((s) => s.currentAsset);
  const petProfile = useStudioStore((s) => s.petProfile);
  const boxColor = useStudioStore((s) => s.boxColor);
  const tierId = useStudioStore((s) => s.tierId);
  const unboxingPhase = useStudioStore((s) => s.unboxingPhase);
  const inspectedItem = useStudioStore((s) => s.inspectedItem);
  const cardFlipped = useStudioStore((s) => s.cardFlipped);
  const openBox3D = useStudioStore((s) => s.openBox3D);
  const inspectItem = useStudioStore((s) => s.inspectItem);

  const captain = petProfile.isDemoPet && petProfile.breedId === "border-collie"
    && !printFinish(currentAsset?.paletteId ?? null);
  const pool = useMemo(() => new BoxTexturePool(), []);
  const [paintedDesign, setPaintedDesign] = useState<string>();
  const ready = !!currentAsset && currentAsset.designId === paintedDesign;

  useEffect(() => {
    return () => {
      pool.dispose();
    };
  }, [pool]);

  useEffect(() => {
    if (!currentAsset) return;
    const palette = printPalette(currentAsset.paletteId);
    let stale = false;
    void pool.redrawAll({
      captain,
      artworkUrl: currentAsset.transparentArtworkUrl,
      toteLayout: currentAsset.toteLayout,
      petName: petProfile.petName.trim() || "My Pup",
      estYear: petProfile.estYear,
      styleSlug: currentAsset.styleSlug,
      palette,
      boxColor,
      tierId,
      lidSubtitle: tierId === "memorial" ? "Always part of the family." : "You’d know that face anywhere.",
    }).then(() => {
      // Two different prints of the same pup must not share a stale texture.
      if (!stale) setPaintedDesign(currentAsset.designId);
    });
    return () => { stale = true; };
  }, [
    pool,
    captain,
    currentAsset,
    petProfile.petName,
    petProfile.estYear,
    boxColor,
    tierId,
  ]);

  // Fast <5ms card-back-only redraw when typing greeting card note
  useEffect(() => {
    pool.redrawCardBack(petProfile.petName, petProfile.customCardMessage);
  }, [pool, petProfile.petName, petProfile.customCardMessage]);

  return (
    <>
    {!ready && loading}
    <div className="relative h-full w-full min-w-0 overflow-hidden" style={{visibility: ready ? "visible" : "hidden"}}>
      {/* 3D WebGL Canvas (Offline Studio Lighting — Zero External HDR CDN!) */}
      <Canvas
        shadows
        dpr={[1, 1.5]}
        camera={{ position: [2.7, 2.55, 3.65], fov: 37 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        style={{ touchAction: "none" }}
      >
        <ambientLight intensity={1.38} />
        <directionalLight
          position={[4, 6, 4]}
          intensity={1.75}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-4, 3, -3]} intensity={0.75} color="#FFF3E0" />

        {/* Pure Offline Studio Environment */}
        <Environment resolution={256} frames={1}>
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#FFF8EE"
            position={[0, 5, 2]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[8, 6, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.2}
            color="#D6F4F7"
            position={[-5, 2, 0]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.1}
            color="#FCE6E2"
            position={[5, 2, -1]}
            rotation={[0, -Math.PI / 2, 0]}
            scale={[6, 4, 1]}
          />
        </Environment>

        <GiftBoxMesh
          textures={pool.bundle}
          boxColor={boxColor}
          tierId={tierId}
          phase={unboxingPhase}
          onBoxClick={openBox3D}
        />

        <GiftItemsMeshes
          captain={captain}
          handleColor={currentAsset && !captain ? printPalette(currentAsset.paletteId).bgHex : undefined}
          textures={pool.bundle}
          tierId={tierId}
          phase={unboxingPhase}
          inspectedItem={inspectedItem}
          cardFlipped={cardFlipped}
          onSelectItem={(id) => inspectItem(id)}
        />

        {!inspectedItem && <ContactShadows
          position={[0, -0.22, 0]}
          opacity={0.25}
          scale={8}
          blur={2.2}
          far={3}
          frames={1}
        />}

        <CameraRig
          isInspecting={unboxingPhase === "inspecting"}
          isOpen={unboxingPhase !== "closed"}
        />
      </Canvas>

    </div>
    </>
  );
}
