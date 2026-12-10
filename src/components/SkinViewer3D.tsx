import { memo, useEffect, useRef } from "react";
import * as skinview3d from "skinview3d";
import * as THREE from "three";
import {
  ArmorLoadout,
  ArmorRigHandle,
  attachArmorRig,
} from "@/services/armorRenderer";

export interface CapePreset {
  id: string;
  name: string;
  textureUrl: string;
}

export const CAPE_PRESETS: CapePreset[] = [
  {
    id: "anniversary15",
    name: "15 周年苦力怕",
    textureUrl: "/mc-assets/capes/anniversary15.png",
  },
  {
    id: "migrator",
    name: "迁移者披风",
    textureUrl: "/mc-assets/capes/migrator.png",
  },
];

export interface OfficialSkinPreset {
  id: string;
  name: string;
  model: "default" | "slim";
  textureUrl: string;
}

/**
 * 100% genuine Mojang official default skins extracted from Minecraft Java Edition.
 */
export const OFFICIAL_SKINS: OfficialSkinPreset[] = [
  {
    id: "steve",
    name: "Steve",
    model: "default",
    textureUrl: "/mc-assets/entity/player/wide/steve.png",
  },
  {
    id: "alex",
    name: "Alex",
    model: "slim",
    textureUrl: "/mc-assets/entity/player/slim/alex.png",
  },
  {
    id: "sunny",
    name: "Sunny",
    model: "default",
    textureUrl: "/mc-assets/entity/player/wide/sunny.png",
  },
  {
    id: "ari",
    name: "Ari",
    model: "slim",
    textureUrl: "/mc-assets/entity/player/slim/ari.png",
  },
  {
    id: "zuri",
    name: "Zuri",
    model: "default",
    textureUrl: "/mc-assets/entity/player/wide/zuri.png",
  },
  {
    id: "efe",
    name: "Efe",
    model: "slim",
    textureUrl: "/mc-assets/entity/player/slim/efe.png",
  },
  {
    id: "kai",
    name: "Kai",
    model: "default",
    textureUrl: "/mc-assets/entity/player/wide/kai.png",
  },
  {
    id: "makena",
    name: "Makena",
    model: "slim",
    textureUrl: "/mc-assets/entity/player/slim/makena.png",
  },
  {
    id: "noor",
    name: "Noor",
    model: "slim",
    textureUrl: "/mc-assets/entity/player/slim/noor.png",
  },
];

export function resolveCapeTextureUrl(capeId?: string): string | null {
  if (!capeId) return null;
  if (capeId.startsWith("data:") || capeId.startsWith("http") || capeId.startsWith("/")) {
    return capeId;
  }
  return CAPE_PRESETS.find((c) => c.id === capeId)?.textureUrl ?? null;
}

interface SkinViewer3DProps {
  width: number;
  height: number;
  skinDataUrl?: string;
  skinPrimary?: string;
  skinSecondary?: string;
  skinEyes?: string;
  capeId?: string;
  model?: "default" | "slim";
  animate?: boolean;
  armorLoadout?: ArmorLoadout;
  shakeNonce?: number;
  autoRotate?: boolean;
  interactive?: boolean;
  zoom?: number;
  className?: string;
}

export const SkinViewer3D = memo(function SkinViewer3D({
  width,
  height,
  skinDataUrl,
  capeId,
  model = "default",
  animate = true,
  armorLoadout,
  shakeNonce = 0,
  autoRotate = false,
  interactive = true,
  zoom = 0.88,
  className,
}: SkinViewer3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerRef = useRef<skinview3d.SkinViewer | null>(null);
  const armorRigRef = useRef<ArmorRigHandle | null>(null);

  // Default to genuine Mojang Steve (classic) or Alex (slim)
  const resolvedSkinUrl =
    skinDataUrl ||
    (model === "slim"
      ? "/mc-assets/entity/player/slim/alex.png"
      : "/mc-assets/entity/player/wide/steve.png");

  const resolvedCapeUrl = resolveCapeTextureUrl(capeId);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const viewer = new skinview3d.SkinViewer({
      canvas,
      width,
      height,
    });
    // Cap pixel ratio to 1.5x to cut GPU fill-rate overhead on HiDPI displays
    viewer.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    viewer.zoom = zoom;
    viewer.autoRotate = autoRotate;
    viewer.autoRotateSpeed = 0.45;
    viewer.playerObject.rotation.y = 0.24;
    viewer.controls.enableZoom = false;
    viewer.controls.enablePan = false;
    viewer.controls.enableRotate = interactive;
    // Lock vertical polar angle (horizontal-only yaw rotation like Axolotl, character stands grounded)
    const groundedPolar = Math.PI / 2 - 0.08;
    viewer.controls.minPolarAngle = groundedPolar;
    viewer.controls.maxPolarAngle = groundedPolar;

    // Grounded soft contact shadow disc beneath the character's feet
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext("2d");
    if (sctx) {
      const grad = sctx.createRadialGradient(64, 64, 4, 64, 64, 60);
      grad.addColorStop(0, "rgba(0, 0, 0, 0.42)");
      grad.addColorStop(0.55, "rgba(0, 0, 0, 0.20)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0.0)");
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeo = new THREE.CircleGeometry(11.5, 32);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, -16.15, 0);
    shadowMesh.scale.set(1.15, 0.78, 1);
    viewer.scene.add(shadowMesh);

    const onVisibility = () => {
      viewer.renderPaused = document.hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);

    const rig = attachArmorRig(viewer);
    viewerRef.current = viewer;
    armorRigRef.current = rig;

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      viewer.scene.remove(shadowMesh);
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      rig.dispose();
      viewer.dispose();
      viewerRef.current = null;
      armorRigRef.current = null;
    };
  }, [width, height, interactive, zoom]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.loadSkin(resolvedSkinUrl, { model });
  }, [resolvedSkinUrl, model]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    if (resolvedCapeUrl) {
      viewer.loadCape(resolvedCapeUrl);
    } else {
      viewer.resetCape();
    }
  }, [resolvedCapeUrl]);

  useEffect(() => {
    const rig = armorRigRef.current;
    if (!rig || !armorLoadout) return;
    rig.update(armorLoadout);
  }, [armorLoadout]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    viewer.autoRotate = autoRotate;
    if (!animate) {
      viewer.animation = null;
      return;
    }
    // Natural standing breathing animation (gentle arm sway, subtle head breath, cape breeze)
    viewer.animation = new skinview3d.FunctionAnimation((player, progress) => {
      const t = progress * 1.8;
      const baseArmZ = Math.PI * 0.022;
      player.skin.leftArm.rotation.z = Math.cos(t) * 0.028 + baseArmZ;
      player.skin.rightArm.rotation.z = -Math.cos(t) * 0.028 - baseArmZ;
      player.skin.leftArm.rotation.x = Math.sin(t * 0.8) * 0.02;
      player.skin.rightArm.rotation.x = -Math.sin(t * 0.8) * 0.02;
      player.skin.head.rotation.x = Math.sin(t) * 0.022;
      player.cape.rotation.x = Math.sin(t) * 0.018 + Math.PI * 0.06;
    });
  }, [animate, autoRotate]);

  // Subtle, crisp micro-shiver when clicking the nametag
  useEffect(() => {
    if (!shakeNonce) return;
    const viewer = viewerRef.current;
    if (!viewer) return;

    const player = viewer.playerObject;
    const start = performance.now();
    const duration = 320;
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const decay = 1 - t;
      player.rotation.z = Math.sin(t * Math.PI * 4) * 0.045 * decay;
      player.position.y = Math.sin(t * Math.PI) * 0.65 * decay;
      player.skin.head.rotation.y = Math.sin(t * Math.PI * 3) * 0.14 * decay;

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        player.rotation.z = 0;
        player.position.y = 0;
        player.skin.head.rotation.y = 0;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      player.rotation.z = 0;
      player.position.y = 0;
      player.skin.head.rotation.y = 0;
    };
  }, [shakeNonce]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
      style={{ width, height }}
    />
  );
});
