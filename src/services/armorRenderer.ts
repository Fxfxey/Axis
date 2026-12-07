import * as THREE from "three";
import type { SkinViewer } from "skinview3d";

export type ArmorSlotId = "helmet" | "chestplate" | "leggings" | "boots";

export type ArmorMaterialId =
  | "none"
  | "leather"
  | "chainmail"
  | "copper"
  | "gold"
  | "iron"
  | "diamond"
  | "netherite"
  | "turtle_scute";

export type TrimPatternId =
  | "none"
  | "bolt"
  | "coast"
  | "dune"
  | "eye"
  | "flow"
  | "host"
  | "raiser"
  | "rib"
  | "sentry"
  | "shaper"
  | "silence"
  | "snout"
  | "spire"
  | "tide"
  | "vex"
  | "ward"
  | "wayfinder"
  | "wild";

export type TrimMaterialId =
  | "amethyst"
  | "copper"
  | "diamond"
  | "emerald"
  | "gold"
  | "iron"
  | "lapis"
  | "netherite"
  | "quartz"
  | "redstone"
  | "resin";

export interface ArmorSlotConfig {
  material: ArmorMaterialId;
  trimPattern: TrimPatternId;
  trimMaterial: TrimMaterialId;
}

export type ArmorLoadout = Record<ArmorSlotId, ArmorSlotConfig>;

export const DEFAULT_ARMOR_LOADOUT: ArmorLoadout = {
  helmet: { material: "none", trimPattern: "none", trimMaterial: "amethyst" },
  chestplate: { material: "none", trimPattern: "none", trimMaterial: "amethyst" },
  leggings: { material: "none", trimPattern: "none", trimMaterial: "amethyst" },
  boots: { material: "none", trimPattern: "none", trimMaterial: "amethyst" },
};

const DARKER_AVAILABLE = new Set(["copper", "diamond", "gold", "iron", "netherite"]);

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(src);
  if (cached) return cached;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function readPalettePixels(img: HTMLImageElement): Array<[number, number, number]> {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext("2d");
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, img.width, img.height).data;
  const colors: Array<[number, number, number]> = [];
  for (let i = 0; i < data.length; i += 4) {
    colors.push([data[i], data[i + 1], data[i + 2]]);
  }
  return colors;
}

/**
 * Composites an official Minecraft 64x32 armor texture + palette-remapped armor trim overlay.
 */
async function buildCompositedArmorCanvas(
  layer: "humanoid" | "humanoid_leggings",
  config: ArmorSlotConfig
): Promise<HTMLCanvasElement | null> {
  if (config.material === "none") return null;

  const baseSrc = `/mc-assets/entity/equipment/${layer}/${config.material}.png`;
  const baseImg = await loadImage(baseSrc);
  if (!baseImg) return null;

  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(baseImg, 0, 0, 64, 32);

  // Classic Minecraft brown tint for leather armor
  if (config.material === "leather") {
    const imgData = ctx.getImageData(0, 0, 64, 32);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 0) {
        d[i] = Math.round((d[i] * 160) / 255);
        d[i + 1] = Math.round((d[i + 1] * 101) / 255);
        d[i + 2] = Math.round((d[i + 2] * 64) / 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Apply official Minecraft trim mask + palette lookup
  if (config.trimPattern !== "none") {
    const useDarker =
      config.trimMaterial === config.material && DARKER_AVAILABLE.has(config.trimMaterial);
    const paletteFile = useDarker
      ? `${config.trimMaterial}_darker.png`
      : `${config.trimMaterial}.png`;

    const [trimImg, basePalImg, targetPalImg] = await Promise.all([
      loadImage(`/mc-assets/trims/entity/${layer}/${config.trimPattern}.png`),
      loadImage(`/mc-assets/palettes/trim_base.png`),
      loadImage(`/mc-assets/palettes/trim/${paletteFile}`),
    ]);

    if (trimImg && basePalImg && targetPalImg) {
      const baseColors = readPalettePixels(basePalImg);
      const targetColors = readPalettePixels(targetPalImg);

      const trimCanvas = document.createElement("canvas");
      trimCanvas.width = 64;
      trimCanvas.height = 32;
      const tctx = trimCanvas.getContext("2d");
      if (tctx && baseColors.length > 0 && targetColors.length > 0) {
        tctx.imageSmoothingEnabled = false;
        tctx.drawImage(trimImg, 0, 0, 64, 32);
        const tData = tctx.getImageData(0, 0, 64, 32);
        const td = tData.data;

        for (let i = 0; i < td.length; i += 4) {
          if (td[i + 3] === 0) continue;
          const r = td[i],
            g = td[i + 1],
            b = td[i + 2];
          // Find closest shade in trim_base.png
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let j = 0; j < baseColors.length; j++) {
            const dr = r - baseColors[j][0];
            const dg = g - baseColors[j][1];
            const db = b - baseColors[j][2];
            const dist = dr * dr + dg * dg + db * db;
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = j;
            }
          }
          const mapped = targetColors[Math.min(bestIdx, targetColors.length - 1)];
          td[i] = mapped[0];
          td[i + 1] = mapped[1];
          td[i + 2] = mapped[2];
        }
        tctx.putImageData(tData, 0, 0);
        ctx.drawImage(trimCanvas, 0, 0);
      }
    }
  }

  return canvas;
}

/**
 * Exact UV mapping copied from skinview3d/libs/model.js (supports horizontal mirror for left limbs).
 */
function setMinecraftBoxUVs(
  box: THREE.BoxGeometry,
  u: number,
  v: number,
  width: number,
  height: number,
  depth: number,
  textureWidth = 64,
  textureHeight = 32,
  mirror = false
) {
  const toFaceVertices = (x1: number, y1: number, x2: number, y2: number) => [
    new THREE.Vector2(x1 / textureWidth, 1.0 - y2 / textureHeight),
    new THREE.Vector2(x2 / textureWidth, 1.0 - y2 / textureHeight),
    new THREE.Vector2(x2 / textureWidth, 1.0 - y1 / textureHeight),
    new THREE.Vector2(x1 / textureWidth, 1.0 - y1 / textureHeight),
  ];

  const top = toFaceVertices(u + depth, v, u + width + depth, v + depth);
  const bottom = toFaceVertices(u + width + depth, v, u + width * 2 + depth, v + depth);
  const left = toFaceVertices(u, v + depth, u + depth, v + depth + height);
  const front = toFaceVertices(u + depth, v + depth, u + width + depth, v + depth + height);
  const right = toFaceVertices(
    u + width + depth,
    v + depth,
    u + width + depth * 2,
    v + depth + height
  );
  const back = toFaceVertices(
    u + width + depth * 2,
    v + depth,
    u + width * 2 + depth * 2,
    v + depth + height
  );

  const normalFace = (f: THREE.Vector2[]) => [f[3], f[2], f[0], f[1]];
  const flippedFace = (f: THREE.Vector2[]) => [f[2], f[3], f[1], f[0]];

  const uvRight = mirror ? flippedFace(left) : normalFace(right);
  const uvLeft = mirror ? flippedFace(right) : normalFace(left);
  const uvTop = mirror ? flippedFace(top) : normalFace(top);
  const uvBottom = mirror
    ? [bottom[1], bottom[0], bottom[2], bottom[3]]
    : [bottom[0], bottom[1], bottom[3], bottom[2]];
  const uvFront = mirror ? flippedFace(front) : normalFace(front);
  const uvBack = mirror ? flippedFace(back) : normalFace(back);

  const newUVData: number[] = [];
  for (const uvArray of [uvRight, uvLeft, uvTop, uvBottom, uvFront, uvBack]) {
    for (const uv of uvArray) {
      newUVData.push(uv.x, uv.y);
    }
  }
  const uvAttr = box.attributes.uv as THREE.BufferAttribute;
  uvAttr.set(new Float32Array(newUVData));
  uvAttr.needsUpdate = true;
}

export interface ArmorRigHandle {
  update: (loadout: ArmorLoadout) => Promise<void>;
  dispose: () => void;
}

function makeArmorMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    transparent: true,
    alphaTest: 0.1,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0.12,
  });
}

/**
 * Attaches real animated 3D Minecraft armor meshes to skinview3d's playerObject.skin.
 */
export function attachArmorRig(viewer: SkinViewer): ArmorRigHandle {
  const skin = viewer.playerObject.skin;

  const matHelmet = makeArmorMaterial();
  const matChest = makeArmorMaterial();
  const matLeggings = makeArmorMaterial();
  const matBoots = makeArmorMaterial();

  const attachToPart = (
    part: { innerLayer: THREE.Object3D },
    mesh: THREE.Mesh
  ) => {
    mesh.position.copy(part.innerLayer.position);
    mesh.visible = false;
    (part.innerLayer.parent ?? part.innerLayer).add(mesh);
  };

  // Helmet (exact alignment inside head)
  const helmetGeo = new THREE.BoxGeometry(9.6, 9.6, 9.6);
  setMinecraftBoxUVs(helmetGeo, 0, 0, 8, 8, 8);
  const helmetMesh = new THREE.Mesh(helmetGeo, matHelmet);
  attachToPart(skin.head, helmetMesh);

  // Chestplate Torso (exact alignment inside body)
  const chestBodyGeo = new THREE.BoxGeometry(9.4, 13.4, 5.4);
  setMinecraftBoxUVs(chestBodyGeo, 16, 16, 8, 12, 4);
  const chestBodyMesh = new THREE.Mesh(chestBodyGeo, matChest);
  attachToPart(skin.body, chestBodyMesh);

  // Chestplate Right & Left Arms (attached to rightArmPivot / leftArmPivot via innerLayer.parent!)
  const chestRArmGeo = new THREE.BoxGeometry(5.4, 13.4, 5.4);
  setMinecraftBoxUVs(chestRArmGeo, 40, 16, 4, 12, 4, 64, 32, false);
  const chestRArmMesh = new THREE.Mesh(chestRArmGeo, matChest);
  attachToPart(skin.rightArm, chestRArmMesh);

  const chestLArmGeo = new THREE.BoxGeometry(5.4, 13.4, 5.4);
  setMinecraftBoxUVs(chestLArmGeo, 40, 16, 4, 12, 4, 64, 32, true);
  const chestLArmMesh = new THREE.Mesh(chestLArmGeo, matChest);
  attachToPart(skin.leftArm, chestLArmMesh);

  // Leggings (Layer 2: tighter inflate so boots overlap cleanly)
  const legPelvisGeo = new THREE.BoxGeometry(8.8, 12.8, 4.8);
  setMinecraftBoxUVs(legPelvisGeo, 16, 16, 8, 12, 4);
  const legPelvisMesh = new THREE.Mesh(legPelvisGeo, matLeggings);
  attachToPart(skin.body, legPelvisMesh);

  const legRGeo = new THREE.BoxGeometry(4.8, 12.8, 4.8);
  setMinecraftBoxUVs(legRGeo, 0, 16, 4, 12, 4, 64, 32, false);
  const legRMesh = new THREE.Mesh(legRGeo, matLeggings);
  attachToPart(skin.rightLeg, legRMesh);

  const legLGeo = new THREE.BoxGeometry(4.8, 12.8, 4.8);
  setMinecraftBoxUVs(legLGeo, 0, 16, 4, 12, 4, 64, 32, true);
  const legLMesh = new THREE.Mesh(legLGeo, matLeggings);
  attachToPart(skin.leftLeg, legLMesh);

  // Boots (Layer 1 on legs, slightly larger than leggings)
  const bootRGeo = new THREE.BoxGeometry(5.5, 13.5, 5.5);
  setMinecraftBoxUVs(bootRGeo, 0, 16, 4, 12, 4, 64, 32, false);
  const bootRMesh = new THREE.Mesh(bootRGeo, matBoots);
  attachToPart(skin.rightLeg, bootRMesh);

  const bootLGeo = new THREE.BoxGeometry(5.5, 13.5, 5.5);
  setMinecraftBoxUVs(bootLGeo, 0, 16, 4, 12, 4, 64, 32, true);
  const bootLMesh = new THREE.Mesh(bootLGeo, matBoots);
  attachToPart(skin.leftLeg, bootLMesh);

  const applyTexture = (
    mat: THREE.MeshStandardMaterial,
    canvas: HTMLCanvasElement | null,
    meshes: THREE.Mesh[]
  ) => {
    if (mat.map) {
      mat.map.dispose();
      mat.map = null;
    }
    if (!canvas) {
      meshes.forEach((m) => (m.visible = false));
      return;
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    mat.map = tex;
    mat.needsUpdate = true;
    meshes.forEach((m) => (m.visible = true));
  };

  return {
    update: async (loadout: ArmorLoadout) => {
      const [cHelmet, cChest, cLegs, cBoots] = await Promise.all([
        buildCompositedArmorCanvas("humanoid", loadout.helmet),
        buildCompositedArmorCanvas("humanoid", loadout.chestplate),
        buildCompositedArmorCanvas("humanoid_leggings", loadout.leggings),
        buildCompositedArmorCanvas("humanoid", loadout.boots),
      ]);
      applyTexture(matHelmet, cHelmet, [helmetMesh]);
      applyTexture(matChest, cChest, [chestBodyMesh, chestRArmMesh, chestLArmMesh]);
      applyTexture(matLeggings, cLegs, [legPelvisMesh, legRMesh, legLMesh]);
      applyTexture(matBoots, cBoots, [bootRMesh, bootLMesh]);
    },
    dispose: () => {
      [helmetMesh, chestBodyMesh, chestRArmMesh, chestLArmMesh, legPelvisMesh, legRMesh, legLMesh, bootRMesh, bootLMesh].forEach((m) => {
        m.parent?.remove(m);
        m.geometry.dispose();
      });
      [matHelmet, matChest, matLeggings, matBoots].forEach((mat) => {
        mat.map?.dispose();
        mat.dispose();
      });
    },
  };
}
