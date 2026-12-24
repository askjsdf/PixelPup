"use client";

import React, { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import * as THREE from "three";
import { BoxColorId, BoxTierId, UnboxingPhase } from "@/types/studio";
import { BOX_COLORS } from "@/lib/brandData";
import { BoxTextureBundle } from "@/lib/texturePool";

interface GiftBoxMeshProps {
  textures: BoxTextureBundle;
  boxColor: BoxColorId;
  tierId: BoxTierId;
  phase: UnboxingPhase;
  onBoxClick: () => void;
}

// 1 Three.js unit = 10cm. Core = 2.8 x 2.0 x 0.75, Deluxe = 3.0 x 2.2 x 0.85
export function GiftBoxMesh({
  textures,
  boxColor,
  tierId,
  phase,
  onBoxClick,
}: GiftBoxMeshProps) {
  const rootRef = useRef<THREE.Group>(null);
  const lidPivotRef = useRef<THREE.Group>(null);
  const tissueLeftRef = useRef<THREE.Group>(null);
  const tissueRightRef = useRef<THREE.Group>(null);
  const tissueLeftMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const tissueRightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const vellumRef = useRef<THREE.Mesh>(null);

  const spec = BOX_COLORS[boxColor];
  const isOpen = phase !== "closed";
  const isInspecting = phase === "inspecting";
  const isDeluxe = tierId === "deluxe";
  const isMemorial = tierId === "memorial";

  const W = 2.8;
  const D = 2.0;
  const H = 0.75;
  const wallT = 0.055;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (rootRef.current) {
      const targetScaleX = isDeluxe ? 1.07 : 1.0;
      const targetScaleY = isDeluxe ? 1.13 : 1.0;
      const targetScaleZ = isDeluxe ? 1.1 : 1.0;
      easing.damp3(
        rootRef.current.scale,
        isInspecting ? [0.002, 0.002, 0.002] : [targetScaleX, targetScaleY, targetScaleZ],
        0.24,
        dt
      );
      // Step box slightly back & down when inspecting a single item center-stage
      const targetY = isInspecting ? -0.58 : -0.18;
      const targetZ = isInspecting ? -0.65 : 0;
      easing.damp3(rootRef.current.position, [0, targetY, targetZ], 0.25, dt);
    }

    if (lidPivotRef.current) {
      const targetLidRotX = isOpen ? -Math.PI * 0.62 : 0;
      easing.damp(lidPivotRef.current.rotation, "x", targetLidRotX, 0.22, dt);
    }

    if (tissueLeftRef.current && tissueRightRef.current) {
      const targetFold = isOpen ? 1.32 : 0;
      easing.damp(tissueLeftRef.current.rotation, "z", targetFold, 0.28, dt);
      easing.damp(tissueRightRef.current.rotation, "z", -targetFold, 0.28, dt);
      if (tissueLeftMatRef.current && tissueRightMatRef.current) {
        const targetOpacity = isOpen ? 0.18 : 0.0;
        easing.damp(tissueLeftMatRef.current, "opacity", targetOpacity, 0.24, dt);
        easing.damp(tissueRightMatRef.current, "opacity", targetOpacity, 0.24, dt);
      }
    }

    if (vellumRef.current) {
      const targetY = isMemorial ? (isOpen ? 1.05 : 0.72) : 0.4;
      const targetRotX = isMemorial && isOpen ? -0.25 : 0;
      easing.damp(vellumRef.current.position, "y", targetY, 0.3, dt);
      easing.damp(vellumRef.current.rotation, "x", targetRotX, 0.3, dt);
      const vMat = vellumRef.current.material as THREE.MeshStandardMaterial;
      easing.damp(
        vMat,
        "opacity",
        isMemorial ? (isInspecting ? 0.08 : isOpen ? 0.78 : 0.0) : 0.0,
        0.25,
        dt
      );
    }
  });

  return (
    <group
      ref={rootRef}
      position={[0, -0.18, 0]}
      onClick={(e) => {
        if (!isOpen) {
          e.stopPropagation();
          onBoxClick();
        }
      }}
      onPointerOver={() => {
        if (!isOpen) document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "auto";
      }}
    >
      {/* Box Base Floor */}
      <mesh position={[0, wallT / 2, 0]} receiveShadow castShadow>
        <boxGeometry args={[W, wallT, D]} />
        <meshStandardMaterial
          color={spec.hex}
          roughness={0.82}
          bumpMap={textures.fabricBump}
          bumpScale={0.008}
        />
      </mesh>

      {/* Interior pixel-cross tissue lining floor */}
      <mesh position={[0, wallT + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[W - wallT * 2.2, D - wallT * 2.2]} />
        <meshStandardMaterial map={textures.tissue} roughness={0.92} />
      </mesh>

      {/* Front Wall */}
      <mesh position={[0, H / 2, D / 2 - wallT / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H, wallT]} />
        <meshStandardMaterial
          color={spec.hex}
          roughness={0.8}
          bumpMap={textures.fabricBump}
          bumpScale={0.008}
        />
      </mesh>
      {/* Official pixelpup Coral/Teal Ribbon stripe wrapping front wall */}
      <mesh position={[W * 0.24, H / 2, D / 2 + 0.003]}>
        <planeGeometry args={[0.22, H]} />
        <meshStandardMaterial color={spec.ribbonHex} roughness={0.52} />
      </mesh>

      {/* Back Wall */}
      <mesh position={[0, H / 2, -D / 2 + wallT / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, H, wallT]} />
        <meshStandardMaterial color={spec.hex} roughness={0.82} />
      </mesh>

      {/* Left Wall */}
      <mesh position={[-W / 2 + wallT / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[wallT, H, D - wallT * 2]} />
        <meshStandardMaterial color={spec.hex} roughness={0.82} />
      </mesh>

      {/* Right Wall */}
      <mesh position={[W / 2 - wallT / 2, H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[wallT, H, D - wallT * 2]} />
        <meshStandardMaterial color={spec.hex} roughness={0.82} />
      </mesh>

      {/* Tissue paper flaps anchored cleanly inside inner side walls (zero closed-box clipping) */}
      <group ref={tissueLeftRef} position={[-W / 2 + wallT + 0.02, H - 0.08, 0]}>
        <mesh position={[(W * 0.42) / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[W * 0.42, D - wallT * 2 - 0.12]} />
          <meshStandardMaterial
            ref={tissueLeftMatRef}
            map={textures.tissue}
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
            roughness={0.9}
          />
        </mesh>
      </group>
      <group ref={tissueRightRef} position={[W / 2 - wallT - 0.02, H - 0.08, 0]}>
        <mesh position={[-(W * 0.42) / 2, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[W * 0.42, D - wallT * 2 - 0.12]} />
          <meshStandardMaterial
            ref={tissueRightMatRef}
            map={textures.tissue}
            transparent
            opacity={0}
            depthWrite={false}
            side={THREE.DoubleSide}
            roughness={0.9}
          />
        </mesh>
      </group>

      {/* Memorial Translucent Vellum Card ("Open whenever your heart is ready.") */}
      <mesh
        ref={vellumRef}
        position={[0, 0.72, 0.05]}
        rotation={[-Math.PI / 2, 0, 0]}
        visible={isMemorial}
      >
        <planeGeometry args={[W - 0.28, D - 0.28]} />
        <meshStandardMaterial
          map={textures.vellum}
          transparent
          opacity={0}
          side={THREE.DoubleSide}
          roughness={0.65}
          depthWrite={false}
        />
      </mesh>

      {/* Hinged Lid Pivot anchored along back top edge */}
      <group ref={lidPivotRef} position={[0, H, -D / 2 + wallT / 2]}>
        {/* Main Lid Board */}
        <mesh position={[0, wallT / 2, D / 2 - wallT / 2]} castShadow receiveShadow>
          <boxGeometry args={[W + 0.02, wallT, D]} />
          <meshStandardMaterial
            color={spec.hex}
            roughness={0.78}
            bumpMap={textures.fabricBump}
            bumpScale={0.008}
          />
        </mesh>

        {/* Outer Lid Artwork Plane (Official pixelpup VI + ribbon) */}
        <mesh
          position={[0, wallT + 0.003, D / 2 - wallT / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[W, D - 0.02]} />
          <meshStandardMaterial
            map={textures.lidOuter}
            roughness={0.72}
            bumpMap={textures.fabricBump}
            bumpScale={0.004}
          />
        </mesh>

        {/* Inner Lid Personalized Card Plane ("MADE ESPECIALLY FOR [DOG]'S HUMAN") */}
        <mesh
          position={[0, -0.003, D / 2 - wallT / 2]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[W - 0.12, D - 0.12]} />
          <meshStandardMaterial map={textures.lidInner} roughness={0.82} />
        </mesh>

        {/* Front tuck-in lip flap of corrugated mailer box */}
        <mesh position={[0, -0.11, D - wallT]} castShadow>
          <boxGeometry args={[W - 0.06, 0.22, wallT * 0.85]} />
          <meshStandardMaterial color={spec.hex} roughness={0.82} />
        </mesh>
      </group>
    </group>
  );
}
