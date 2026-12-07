import { LoaderType } from "@/data/mockData";

export type PresetIconId = "grass" | "anvil" | "fox" | "fabric" | "quilt" | "optifine";

export const PRESET_ICONS: { id: PresetIconId; label: string }[] = [
  { id: "grass", label: "草方块" },
  { id: "anvil", label: "铁砧" },
  { id: "fox", label: "小狐狸" },
  { id: "fabric", label: "织布卷轴" },
  { id: "quilt", label: "拼布宝石" },
  { id: "optifine", label: "光学棱镜" },
];

export function defaultIconForLoader(loader: LoaderType): PresetIconId {
  switch (loader) {
    case "Forge":
    case "Cleanroom":
      return "anvil";
    case "NeoForge":
      return "fox";
    case "Fabric":
    case "Legacy Fabric":
    case "Babric":
      return "fabric";
    case "Quilt":
      return "quilt";
    case "OptiFine":
      return "optifine";
    default:
      return "grass";
  }
}

export function McPixelIcon({
  iconId,
  size = 40,
  className,
}: {
  iconId: PresetIconId;
  size?: number;
  className?: string;
}) {
  switch (iconId) {
    case "anvil":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* Classic Minecraft Iron Anvil */}
          <rect x="2" y="2" width="12" height="3" fill="#6b7280" />
          <rect x="2" y="2" width="12" height="1" fill="#9ca3af" />
          <rect x="3" y="5" width="10" height="1" fill="#4b5563" />
          <rect x="5" y="6" width="6" height="4" fill="#374151" />
          <rect x="6" y="6" width="4" height="4" fill="#4b5563" />
          <rect x="3" y="10" width="10" height="2" fill="#4b5563" />
          <rect x="2" y="12" width="12" height="2" fill="#374151" />
          <rect x="2" y="13" width="12" height="1" fill="#1f2937" />
        </svg>
      );

    case "fox":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* Cute Minecraft Fox Head (NeoForge Mascot) */}
          {/* Ears */}
          <rect x="2" y="2" width="3" height="3" fill="#d96b27" />
          <rect x="3" y="3" width="1" height="2" fill="#2b211b" />
          <rect x="11" y="2" width="3" height="3" fill="#d96b27" />
          <rect x="12" y="3" width="1" height="2" fill="#2b211b" />
          {/* Head Base */}
          <rect x="2" y="5" width="12" height="8" fill="#ea7a2e" />
          <rect x="3" y="5" width="10" height="3" fill="#f38d3f" />
          {/* White Cheeks */}
          <rect x="2" y="10" width="4" height="3" fill="#f8fafc" />
          <rect x="10" y="10" width="4" height="3" fill="#f8fafc" />
          {/* Eyes */}
          <rect x="3" y="9" width="1" height="1" fill="#ffffff" />
          <rect x="4" y="9" width="1" height="1" fill="#111827" />
          <rect x="12" y="9" width="1" height="1" fill="#ffffff" />
          <rect x="11" y="9" width="1" height="1" fill="#111827" />
          {/* Snout & Nose */}
          <rect x="5" y="10" width="6" height="4" fill="#ea7a2e" />
          <rect x="6" y="12" width="4" height="2" fill="#f8fafc" />
          <rect x="7" y="11" width="2" height="2" fill="#1f2937" />
        </svg>
      );

    case "fabric":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* Fabric Parchment Scroll */}
          <rect x="4" y="2" width="9" height="12" fill="#e7d7b9" />
          <rect x="3" y="2" width="10" height="2" fill="#d6c096" />
          <rect x="3" y="12" width="10" height="2" fill="#c4aa7a" />
          <rect x="6" y="5" width="5" height="1" fill="#7c6340" />
          <rect x="6" y="7" width="4" height="1" fill="#7c6340" />
          <rect x="6" y="9" width="5" height="1" fill="#7c6340" />
          <rect x="2" y="3" width="2" height="10" fill="#b09260" />
        </svg>
      );

    case "quilt":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* Quilt Patchwork Diamond */}
          <rect x="2" y="2" width="6" height="6" fill="#9333ea" />
          <rect x="8" y="2" width="6" height="6" fill="#ec4899" />
          <rect x="2" y="8" width="6" height="6" fill="#38bdf8" />
          <rect x="8" y="8" width="6" height="6" fill="#a855f7" />
          <rect x="6" y="6" width="4" height="4" fill="#f8fafc" />
        </svg>
      );

    case "optifine":
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* OptiFine Red/Gold Emblem */}
          <rect x="2" y="2" width="12" height="12" fill="#991b1b" />
          <rect x="3" y="3" width="10" height="10" fill="#dc2626" />
          <rect x="4" y="5" width="3" height="6" fill="#fef08a" />
          <rect x="5" y="6" width="1" height="4" fill="#dc2626" />
          <rect x="9" y="5" width="3" height="1" fill="#fef08a" />
          <rect x="9" y="5" width="1" height="6" fill="#fef08a" />
          <rect x="9" y="8" width="2" height="1" fill="#fef08a" />
        </svg>
      );

    case "grass":
    default:
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 16 16"
          shapeRendering="crispEdges"
          className={className}
        >
          {/* Classic Grass Block */}
          <rect x="2" y="2" width="12" height="12" fill="#7c5233" />
          <rect x="2" y="2" width="12" height="4" fill="#4caf50" />
          <rect x="2" y="6" width="2" height="2" fill="#4caf50" />
          <rect x="6" y="6" width="3" height="1" fill="#4caf50" />
          <rect x="11" y="6" width="2" height="2" fill="#388e3c" />
          <rect x="3" y="3" width="3" height="1" fill="#81c784" />
          <rect x="9" y="3" width="3" height="1" fill="#66bb6a" />
          <rect x="4" y="9" width="2" height="2" fill="#5d3b22" />
          <rect x="10" y="10" width="2" height="2" fill="#5d3b22" />
          <rect x="7" y="11" width="2" height="1" fill="#91623f" />
        </svg>
      );
  }
}

export function InstanceEmblem({
  iconDataUrl,
  presetIcon,
  loader,
  size = 44,
}: {
  iconDataUrl?: string;
  presetIcon?: PresetIconId;
  loader: LoaderType;
  size?: number;
}) {
  if (iconDataUrl) {
    return (
      <img
        src={iconDataUrl}
        alt="instance icon"
        style={{ width: size, height: size }}
        className="object-cover border border-white/20 shrink-0"
      />
    );
  }
  const iconId = presetIcon ?? defaultIconForLoader(loader);
  return (
    <div
      style={{ width: size, height: size }}
      className="bg-black/45 border border-white/15 flex items-center justify-center shrink-0 backdrop-blur-xs"
    >
      <McPixelIcon iconId={iconId} size={Math.round(size * 0.78)} />
    </div>
  );
}
