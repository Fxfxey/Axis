import { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Globe,
  MoveHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { AccountItem } from "@/data/mockData";
import {
  CAPE_PRESETS,
  OFFICIAL_SKINS,
  SkinViewer3D,
} from "@/components/SkinViewer3D";
import {
  ArmorLoadout,
  ArmorMaterialId,
  ArmorSlotId,
  DEFAULT_ARMOR_LOADOUT,
  TrimMaterialId,
  TrimPatternId,
} from "@/services/armorRenderer";
import {
  invokeStartMsDeviceLogin,
  MsDeviceCodeInfo,
} from "@/services/launcherApi";
import { cn } from "@/lib/utils";

export interface SavedSkinEntry {
  id: string;
  name: string;
  model: "default" | "slim";
  skinDataUrl: string;
  capeId?: string;
}

interface SkinStudioViewProps {
  accounts: AccountItem[];
  activeAccountId: string;
  onSelectAccount: (id: string) => void;
  onAddOfflineAccount: (username: string) => void;
  onUpdateAccountSkin: (
    accountId: string,
    patch: {
      skinDataUrl?: string;
      skinModel?: "default" | "slim";
      capeId?: string;
      capeName?: string;
    }
  ) => void;
  onNotify: (msg: string) => void;
}

const ARMOR_SLOTS: { id: ArmorSlotId; label: string }[] = [
  { id: "helmet", label: "头盔" },
  { id: "chestplate", label: "胸甲" },
  { id: "leggings", label: "护腿" },
  { id: "boots", label: "靴子" },
];

const ARMOR_MATERIALS: { id: ArmorMaterialId; label: string; itemPrefix: string }[] = [
  { id: "none", label: "无", itemPrefix: "" },
  { id: "leather", label: "皮革", itemPrefix: "leather" },
  { id: "chainmail", label: "锁链", itemPrefix: "chainmail" },
  { id: "copper", label: "铜", itemPrefix: "copper" },
  { id: "gold", label: "金", itemPrefix: "golden" },
  { id: "iron", label: "铁", itemPrefix: "iron" },
  { id: "diamond", label: "钻石", itemPrefix: "diamond" },
  { id: "netherite", label: "下界合金", itemPrefix: "netherite" },
  { id: "turtle_scute", label: "海龟壳", itemPrefix: "turtle" },
];

function armorMaterialIconSrc(mat: ArmorMaterialId, slot: ArmorSlotId): string | null {
  if (mat === "none") return null;
  if (mat === "turtle_scute") return "/mc-assets/item/turtle_helmet.png";
  const prefix = ARMOR_MATERIALS.find((m) => m.id === mat)?.itemPrefix ?? mat;
  return `/mc-assets/item/${prefix}_${slot}.png`;
}

function armorSlotIconSrc(slot: ArmorSlotId, mat: ArmorMaterialId): string {
  const real = armorMaterialIconSrc(mat, slot);
  if (real) return real;
  return `/mc-assets/item/iron_${slot}.png`;
}

const TRIM_MATERIAL_ITEM_FILE: Record<TrimMaterialId, string> = {
  amethyst: "amethyst_shard",
  copper: "copper_ingot",
  diamond: "diamond",
  emerald: "emerald",
  gold: "gold_ingot",
  iron: "iron_ingot",
  lapis: "lapis_lazuli",
  netherite: "netherite_ingot",
  quartz: "quartz",
  redstone: "redstone",
  resin: "resin_brick",
};

const TRIM_PATTERNS: { id: TrimPatternId; label: string }[] = [
  { id: "none", label: "无纹饰" },
  { id: "silence", label: "幽静 Silence" },
  { id: "ward", label: "监守 Ward" },
  { id: "eye", label: "眼眸 Eye" },
  { id: "spire", label: "尖塔 Spire" },
  { id: "vex", label: "恼鬼 Vex" },
  { id: "tide", label: "潮汐 Tide" },
  { id: "bolt", label: "旋涡 Bolt" },
  { id: "flow", label: "狂风 Flow" },
  { id: "sentry", label: "哨兵 Sentry" },
  { id: "coast", label: "海岸 Coast" },
  { id: "dune", label: "沙丘 Dune" },
  { id: "wild", label: "荒野 Wild" },
  { id: "rib", label: "肋骨 Rib" },
  { id: "snout", label: "猪鼻 Snout" },
  { id: "wayfinder", label: "寻路 Wayfinder" },
  { id: "shaper", label: "塑造 Shaper" },
  { id: "raiser", label: "牧民 Raiser" },
  { id: "host", label: "东道 Host" },
];

const TRIM_MATERIALS: { id: TrimMaterialId; label: string; color: string }[] = [
  { id: "amethyst", label: "紫水晶", color: "#a855f7" },
  { id: "diamond", label: "钻石", color: "#22d3ee" },
  { id: "emerald", label: "绿宝石", color: "#10b981" },
  { id: "gold", label: "金", color: "#facc15" },
  { id: "redstone", label: "红石", color: "#ef4444" },
  { id: "lapis", label: "青金石", color: "#3b82f6" },
  { id: "quartz", label: "石英", color: "#f1f5f9" },
  { id: "iron", label: "铁", color: "#cbd5e1" },
  { id: "copper", label: "铜", color: "#ea580c" },
  { id: "netherite", label: "下界合金", color: "#57534e" },
  { id: "resin", label: "树脂", color: "#f97316" },
];

/**
 * Renders the crisp pixel-exact front face (x=1..11, y=1..17) of a 64x32 Minecraft cape PNG.
 */
function CapeFrontThumb({ src, alt }: { src: string; alt: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      const scaleX = img.width / 64;
      const scaleY = img.height / 32;
      ctx.drawImage(
        img,
        1 * scaleX,
        1 * scaleY,
        10 * scaleX,
        16 * scaleY,
        0,
        0,
        canvas.width,
        canvas.height
      );
    };
    img.src = src;
  }, [src]);

  return (
    <canvas
      ref={canvasRef}
      width={50}
      height={80}
      aria-label={alt}
      className="w-12 h-19 border border-white/15 bg-black/30"
      style={{ imageRendering: "pixelated" }}
    />
  );
}

export function SkinStudioView({
  accounts,
  activeAccountId,
  onSelectAccount,
  onAddOfflineAccount,
  onUpdateAccountSkin,
  onNotify,
}: SkinStudioViewProps) {
  const active: AccountItem = accounts.find((a) => a.id === activeAccountId) ??
    accounts[0] ?? {
      id: "guest-preview",
      username: "Steve",
      uuid: "",
      type: "offline",
      skinPrimary: "#0ea5a4",
      skinSecondary: "#3b2718",
      skinEyes: "#4c3b9e",
    };

  const [rightTab, setRightTab] = useState<"saved" | "official" | "accounts">(
    accounts.length === 0 ? "accounts" : "official"
  );
  const [subPanel, setSubPanel] = useState<"none" | "edit" | "armor" | "lookup">("none");
  const [shakeNonce, setShakeNonce] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const [savedSkins, setSavedSkins] = useState<SavedSkinEntry[]>([]);

  // Edit panel draft
  const [draftModel, setDraftModel] = useState<"default" | "slim">(
    active.skinModel ?? "default"
  );
  const [draftCapeId, setDraftCapeId] = useState<string | undefined>(active.capeId);
  const [draftSkinUrl, setDraftSkinUrl] = useState<string | undefined>(active.skinDataUrl);

  // Real 3D Armor + Official Trim Loadout
  const [selectedSlot, setSelectedSlot] = useState<ArmorSlotId>("chestplate");
  const [armorLoadout, setArmorLoadout] = useState<ArmorLoadout>(DEFAULT_ARMOR_LOADOUT);

  // Lookup & Account inputs
  const [lookupName, setLookupName] = useState("");
  const [offlineName, setOfflineName] = useState("");
  const [msDeviceCode, setMsDeviceCode] = useState<MsDeviceCodeInfo | null>(null);
  const [msLoading, setMsLoading] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const customCapeInputRef = useRef<HTMLInputElement | null>(null);

  const currentModel = subPanel === "edit" ? draftModel : active.skinModel ?? "default";
  const currentCapeId = subPanel === "edit" ? draftCapeId : active.capeId;
  const currentSkinUrl = subPanel === "edit" ? draftSkinUrl : active.skinDataUrl;

  const openEditPanel = () => {
    setDraftModel(active.skinModel ?? "default");
    setDraftCapeId(active.capeId);
    setDraftSkinUrl(active.skinDataUrl);
    setSubPanel("edit");
  };

  const handleImportPngFile = (file: File, applyToEditDraft = false) => {
    if (!file.type.includes("png") && !file.name.toLowerCase().endsWith(".png")) {
      onNotify("请上传标准 Minecraft .png 皮肤纹理文件");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const dataUrl = reader.result;
      if (applyToEditDraft) {
        setDraftSkinUrl(dataUrl);
        onNotify(`已替换预览纹理：${file.name}（点击保存生效）`);
        return;
      }
      const entry: SavedSkinEntry = {
        id: `skin-${Date.now()}`,
        name: file.name.replace(/\.png$/i, ""),
        model: active.skinModel ?? "default",
        skinDataUrl: dataUrl,
        capeId: active.capeId,
      };
      setSavedSkins((prev) => [entry, ...prev]);
      onUpdateAccountSkin(active.id, { skinDataUrl: dataUrl });
      onNotify(`已添加并穿戴皮肤：${entry.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleUploadCustomCape = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDraftCapeId(reader.result);
        onNotify(`已加载自定义披风：${file.name}（旋转 3D 角色查看背面）`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportTexture = () => {
    const url =
      currentSkinUrl ||
      (currentModel === "slim"
        ? "/mc-assets/entity/player/slim/alex.png"
        : "/mc-assets/entity/player/wide/steve.png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${active.username}-skin.png`;
    a.click();
    onNotify(`已导出纹理：${active.username}-skin.png`);
  };

  const handleLookupPlayerSkin = () => {
    const target = lookupName.trim();
    if (!target) {
      onNotify("请输入正版玩家 ID，例如 Notch 或 Jeb_");
      return;
    }
    const remoteUrl = `https://minotar.net/skin/${encodeURIComponent(target)}`;
    const entry: SavedSkinEntry = {
      id: `skin-player-${Date.now()}`,
      name: `玩家 ${target}`,
      model: "default",
      skinDataUrl: remoteUrl,
    };
    setSavedSkins((prev) => [entry, ...prev]);
    onUpdateAccountSkin(active.id, { skinDataUrl: remoteUrl });
    setSubPanel("none");
    setRightTab("saved");
    setLookupName("");
    onNotify(`已拉取并穿戴玩家 ${target} 的皮肤`);
  };

  const updateCurrentSlot = (patch: Partial<ArmorLoadout[ArmorSlotId]>) => {
    setArmorLoadout((prev) => ({
      ...prev,
      [selectedSlot]: { ...prev[selectedSlot], ...patch },
    }));
  };

  const equipFullArmorSet = (
    material: ArmorMaterialId,
    trimPattern: TrimPatternId,
    trimMaterial: TrimMaterialId
  ) => {
    const legMat = material === "turtle_scute" ? "diamond" : material;
    setArmorLoadout({
      helmet: { material, trimPattern, trimMaterial },
      chestplate: { material: legMat, trimPattern, trimMaterial },
      leggings: { material: legMat, trimPattern, trimMaterial },
      boots: { material: legMat, trimPattern, trimMaterial },
    });
  };

  const currentSlotCfg = armorLoadout[selectedSlot];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pb-8 items-start">
      {/* LEFT FIXED STICKY 3D CHARACTER STAGE */}
      <section className="lg:col-span-4 lg:sticky lg:top-0 lg:h-[calc(100vh-148px)] min-h-[500px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 flex flex-col items-center justify-between gap-4 relative">
        <div className="w-full flex items-center justify-between">
          <div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
              SKIN_SELECTOR // 3D 实时渲染
            </div>
            <h1 className="text-lg font-extrabold tracking-tight">皮肤选择器</h1>
          </div>
        </div>

        {/* Floating Clickable Nametag (click to shake character!) + 3D WebGL Canvas */}
        <div className="flex flex-col items-center justify-center flex-1 w-full py-2">
          <button
            type="button"
            onClick={() => setShakeNonce((n) => n + 1)}
            title="点击逗角色抖动"
            className="px-3.5 py-1 bg-black/65 hover:bg-black/85 border border-white/15 hover:border-[var(--signal)] font-mono-tech text-sm font-bold text-white tracking-wide mb-1 cursor-pointer active:scale-95 transition-all select-none"
          >
            {active.username}
          </button>

          <div className="relative flex items-center justify-center">
            <SkinViewer3D
              width={255}
              height={325}
              skinDataUrl={currentSkinUrl}
              capeId={currentCapeId}
              model={currentModel}
              animate
              armorLoadout={armorLoadout}
              shakeNonce={shakeNonce}
              autoRotate={false}
              interactive
              zoom={0.9}
              className="cursor-grab active:cursor-grabbing"
            />
          </div>

          <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5 mt-1 select-none">
            <MoveHorizontal className="w-3.5 h-3.5" />
            <span>拖动以 360° 旋转（背面可看披风）</span>
          </div>
        </div>

        {/* Bottom Dual Action Bar */}
        <div className="w-full grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-hairline)]">
          <button
            onClick={() => (subPanel === "edit" ? setSubPanel("none") : openEditPanel())}
            className={cn(
              "h-9.5 border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              subPanel === "edit"
                ? "border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)]"
                : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]"
            )}
          >
            <Pencil className="w-3.5 h-3.5" />
            编辑皮肤与披风
          </button>
          <button
            onClick={() => setSubPanel(subPanel === "armor" ? "none" : "armor")}
            className={cn(
              "h-9.5 border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              subPanel === "armor"
                ? "border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)]"
                : "border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]"
            )}
          >
            <Shield className="w-3.5 h-3.5" />
            盔甲与纹饰
          </button>
        </div>
      </section>

      {/* RIGHT WORKSPACE AREA */}
      <section className="lg:col-span-8 flex flex-col gap-4">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-2.5">
          <div className="flex items-center gap-1">
            {(
              [
                { id: "saved", label: "已保存皮肤" },
                { id: "official", label: "官方皮肤 (9)" },
                { id: "accounts", label: `账号切换 (${accounts.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setRightTab(t.id);
                  setSubPanel("none");
                }}
                className={cn(
                  "h-8 px-3.5 text-xs font-medium transition-colors cursor-pointer",
                  rightTab === t.id && subPanel === "none"
                    ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSubPanel(subPanel === "lookup" ? "none" : "lookup")}
              className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              查找玩家皮肤
            </button>
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/png"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportPngFile(f, false);
              }}
              className="hidden"
            />
            <button
              onClick={() => uploadInputRef.current?.click()}
              className="h-8 px-3.5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              创建皮肤
            </button>
          </div>
        </div>

        {/* Sub-Panel A: Lookup Player Skin */}
        {subPanel === "lookup" && (
          <div className="border border-[var(--signal)] bg-[var(--bg-panel)] p-4 flex flex-wrap items-center gap-2.5">
            <span className="font-mono-tech text-[11px] font-bold">PLAYER_LOOKUP //</span>
            <input
              type="text"
              value={lookupName}
              onChange={(e) => setLookupName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLookupPlayerSkin()}
              placeholder="输入 Minecraft 正版玩家 ID（如 Notch / Jeb_）"
              className="flex-1 min-w-[200px] h-9 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
            />
            <button
              onClick={handleLookupPlayerSkin}
              className="h-9 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold cursor-pointer"
            >
              拉取并穿戴
            </button>
            <button
              onClick={() => setSubPanel("none")}
              className="h-9 px-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Sub-Panel B: Edit Skin & Real Official Capes */}
        {subPanel === "edit" && (
          <div className="border border-[var(--signal)] bg-[var(--bg-panel)] p-5 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <div>
                  <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    EDITING // 实时同步左侧 3D 舞台
                  </div>
                  <h2 className="text-base font-extrabold">编辑皮肤与官方披风</h2>
                </div>
                <button
                  onClick={() => setSubPanel("none")}
                  className="h-7.5 px-2.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> 关闭
                </button>
              </div>

              {/* Texture Actions */}
              <div className="space-y-2">
                <div className="text-xs font-bold">纹理</div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <button
                    onClick={handleExportTexture}
                    className="h-9 px-3.5 border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    导出纹理 (.png)
                  </button>
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept="image/png"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportPngFile(f, true);
                    }}
                    className="hidden"
                  />
                  <button
                    onClick={() => replaceInputRef.current?.click()}
                    className="h-9 px-3.5 border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    替换纹理 (.png)
                  </button>
                </div>
              </div>

              {/* Arm Style */}
              <div className="space-y-2">
                <div className="text-xs font-bold">手臂样式</div>
                <div className="grid grid-cols-2 gap-2.5 max-w-md">
                  {(
                    [
                      { id: "default", label: "粗 (标准 Steve 4px)" },
                      { id: "slim", label: "细 (纤细 Alex 3px)" },
                    ] as const
                  ).map((arm) => (
                    <button
                      key={arm.id}
                      onClick={() => setDraftModel(arm.id)}
                      className={cn(
                        "h-9.5 px-3 border text-xs text-left flex items-center gap-2 cursor-pointer transition-colors",
                        draftModel === arm.id
                          ? "border-[var(--signal)] bg-[var(--signal-soft)] font-bold"
                          : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                      )}
                    >
                      <span
                        className={cn(
                          "w-3 h-3 rounded-full border flex items-center justify-center",
                          draftModel === arm.id
                            ? "border-[var(--signal)]"
                            : "border-[var(--border-strong)]"
                        )}
                      >
                        {draftModel === arm.id && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--signal)]" />
                        )}
                      </span>
                      {arm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Real Official Mojang Capes + Custom Cape Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">官方披风与自定义披风（64×32 PNG）</span>
                  <input
                    ref={customCapeInputRef}
                    type="file"
                    accept="image/png"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadCustomCape(f);
                    }}
                    className="hidden"
                  />
                  <button
                    onClick={() => customCapeInputRef.current?.click()}
                    className="h-7 px-2.5 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" /> 上传自定义披风
                  </button>
                </div>

                <div className="flex items-stretch gap-3 flex-wrap">
                  <button
                    onClick={() => setDraftCapeId(undefined)}
                    className={cn(
                      "w-24 py-3 border flex flex-col items-center justify-center gap-1.5 text-xs cursor-pointer transition-colors",
                      !draftCapeId
                        ? "border-[var(--signal)] bg-[var(--signal-soft)] font-bold"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <X className="w-5 h-5" />
                    <span>无披风</span>
                  </button>

                  {CAPE_PRESETS.map((cape) => {
                    const selected = draftCapeId === cape.id;
                    return (
                      <button
                        key={cape.id}
                        onClick={() => setDraftCapeId(cape.id)}
                        className={cn(
                          "w-24 p-2 border flex flex-col items-center justify-between gap-2 cursor-pointer transition-all",
                          selected
                            ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        <CapeFrontThumb src={cape.textureUrl} alt={cape.name} />
                        <span className="text-[10px] font-bold truncate w-full text-center">
                          {cape.name}
                        </span>
                      </button>
                    );
                  })}

                  {draftCapeId?.startsWith("data:") && (
                    <div className="w-24 p-2 border border-[var(--signal)] bg-[var(--signal-soft)] flex flex-col items-center justify-between gap-2">
                      <CapeFrontThumb src={draftCapeId} alt="自定义披风" />
                      <span className="text-[10px] font-bold">自定义披风</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-hairline)]">
              <button
                onClick={() => setSubPanel("none")}
                className="h-9 px-4 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                onClick={() => {
                  const capeName =
                    CAPE_PRESETS.find((c) => c.id === draftCapeId)?.name ??
                    (draftCapeId?.startsWith("data:") ? "自定义披风" : "无披风");
                  onUpdateAccountSkin(active.id, {
                    skinModel: draftModel,
                    capeId: draftCapeId,
                    capeName,
                    skinDataUrl: draftSkinUrl,
                  });
                  setSubPanel("none");
                  onNotify("皮肤、臂型与披风配置已保存");
                }}
                className="h-9 px-5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                保存皮肤
              </button>
            </div>
          </div>
        )}

        {/* Sub-Panel C: REAL 3D Armor + Official Minecraft Trim Palette Try-On */}
        {subPanel === "armor" && (
          <div className="border border-[var(--signal)] bg-[var(--bg-panel)] p-5 space-y-5 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <div>
                  <h2 className="text-base font-extrabold">3D 盔甲与锻造纹饰试穿</h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    采用 Minecraft 官方原版盔甲层与 `trim_base.png` 调色板像素级实时渲染在左侧 3D 角色上。
                  </p>
                </div>
                <button
                  onClick={() => setSubPanel("none")}
                  className="h-7.5 px-2.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> 关闭
                </button>
              </div>

              {/* Armor Slot Selector + Quick Full Set */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">盔甲部位</span>
                  <button
                    onClick={() =>
                      equipFullArmorSet(
                        currentSlotCfg.material === "none" ? "netherite" : currentSlotCfg.material,
                        currentSlotCfg.trimPattern === "none" ? "silence" : currentSlotCfg.trimPattern,
                        currentSlotCfg.trimMaterial
                      )
                    }
                    className="h-7 px-2.5 border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    应用当前材质与纹饰到全套
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ARMOR_SLOTS.map((slot) => {
                    const cfg = armorLoadout[slot.id];
                    const activeSlot = selectedSlot === slot.id;
                    return (
                      <button
                        key={slot.id}
                        onClick={() => setSelectedSlot(slot.id)}
                        title={slot.label}
                        className={cn(
                          "w-11 h-11 border flex items-center justify-center cursor-pointer transition-all relative",
                          activeSlot
                            ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        <img
                          src={armorSlotIconSrc(slot.id, cfg.material)}
                          alt={slot.label}
                          className={cn(
                            "w-7 h-7",
                            cfg.material === "none" && "opacity-45 grayscale"
                          )}
                          style={{ imageRendering: "pixelated" }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Armor Material (Official Minecraft Item Icons!) */}
              <div className="space-y-2">
                <div className="text-xs font-bold">盔甲材质</div>
                <div className="flex items-center gap-2 flex-wrap">
                  {ARMOR_MATERIALS.filter(
                    (m) => m.id !== "turtle_scute" || selectedSlot === "helmet"
                  ).map((mat) => {
                    const activeMat = currentSlotCfg.material === mat.id;
                    const iconSrc = armorMaterialIconSrc(mat.id, selectedSlot);
                    return (
                      <button
                        key={mat.id}
                        onClick={() => updateCurrentSlot({ material: mat.id })}
                        title={mat.label}
                        className={cn(
                          "w-10 h-10 border flex items-center justify-center cursor-pointer transition-all",
                          activeMat
                            ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        {iconSrc ? (
                          <img
                            src={iconSrc}
                            alt={mat.label}
                            className="w-6.5 h-6.5"
                            style={{ imageRendering: "pixelated" }}
                          />
                        ) : (
                          <X className="w-4 h-4 text-[var(--text-muted)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Trim Pattern (18 Official Smithing Template Icons!) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">纹饰图案</span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {TRIM_PATTERNS.find((p) => p.id === currentSlotCfg.trimPattern)?.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TRIM_PATTERNS.map((pat) => {
                    const activePat = currentSlotCfg.trimPattern === pat.id;
                    return (
                      <button
                        key={pat.id}
                        onClick={() => updateCurrentSlot({ trimPattern: pat.id })}
                        title={pat.label}
                        className={cn(
                          "w-10 h-10 border flex items-center justify-center cursor-pointer transition-all",
                          activePat
                            ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        {pat.id === "none" ? (
                          <X className="w-4 h-4 text-[var(--text-muted)]" />
                        ) : (
                          <img
                            src={`/mc-assets/item/${pat.id}_armor_trim_smithing_template.png`}
                            alt={pat.label}
                            className="w-6.5 h-6.5"
                            style={{ imageRendering: "pixelated" }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Trim Material Palette (11 Official Ore/Ingot Icons!) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">纹饰材料</span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {TRIM_MATERIALS.find((m) => m.id === currentSlotCfg.trimMaterial)?.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {TRIM_MATERIALS.map((tm) => {
                    const activeTm = currentSlotCfg.trimMaterial === tm.id;
                    return (
                      <button
                        key={tm.id}
                        onClick={() => updateCurrentSlot({ trimMaterial: tm.id })}
                        title={tm.label}
                        className={cn(
                          "w-10 h-10 border flex items-center justify-center cursor-pointer transition-all",
                          activeTm
                            ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                        )}
                      >
                        <img
                          src={`/mc-assets/item/${TRIM_MATERIAL_ITEM_FILE[tm.id]}.png`}
                          alt={tm.label}
                          className="w-6.5 h-6.5"
                          style={{ imageRendering: "pixelated" }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-[var(--border-hairline)]">
              <button
                onClick={() => setArmorLoadout(DEFAULT_ARMOR_LOADOUT)}
                className="h-9 px-3.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                脱下全部盔甲
              </button>
              <button
                onClick={() => {
                  setSubPanel("none");
                  onNotify("盔甲与纹饰预览已保留在 3D 展示台");
                }}
                className="h-9 px-5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                完成试穿
              </button>
            </div>
          </div>
        )}

        {/* Main Right View 1: Saved Skins Wardrobe */}
        {subPanel !== "edit" && subPanel !== "armor" && rightTab === "saved" && (
          <div className="space-y-3">
            <div className="text-xs font-bold text-[var(--text-secondary)]">
              已保存皮肤 ({savedSkins.length})
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div
                onClick={() => uploadInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleImportPngFile(file, false);
                }}
                className={cn(
                  "h-64 border border-dashed flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors",
                  isDragging
                    ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--bg-panel)] hover:border-[var(--signal)]"
                )}
              >
                <Plus className="w-7 h-7 text-[var(--text-muted)]" />
                <div className="text-xs font-bold">添加皮肤</div>
                <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
                  点击或拖放 .PNG
                </div>
              </div>

              {savedSkins.map((skin) => {
                const isEquipped = skin.skinDataUrl === active.skinDataUrl;
                return (
                  <div
                    key={skin.id}
                    onClick={() => {
                      onUpdateAccountSkin(active.id, {
                        skinDataUrl: skin.skinDataUrl,
                        skinModel: skin.model,
                        capeId: skin.capeId,
                      });
                      onNotify(`已切换皮肤：${skin.name}`);
                    }}
                    className={cn(
                      "h-64 border bg-[var(--bg-panel)] flex flex-col items-center justify-between p-3 cursor-pointer transition-all relative overflow-hidden",
                      isEquipped
                        ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                        : "border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {isEquipped && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-[var(--signal)] text-[var(--signal-ink)] font-mono-tech text-[9px] font-bold">
                        USING
                      </span>
                    )}
                    <div className="flex-1 flex items-center justify-center overflow-hidden">
                      <SkinViewer3D
                        width={150}
                        height={185}
                        skinDataUrl={skin.skinDataUrl}
                        model={skin.model}
                        animate={false}
                        autoRotate={false}
                        interactive={false}
                        zoom={0.95}
                      />
                    </div>
                    <div className="w-full text-center text-xs font-bold truncate pt-1">
                      {skin.name}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Right View 2: 9 Genuine Official Mojang Default Skins */}
        {subPanel !== "edit" && subPanel !== "armor" && rightTab === "official" && (
          <div className="space-y-3">
            <div className="text-xs font-bold text-[var(--text-secondary)]">
              Minecraft 官方默认皮肤（Steve / Alex 及全部 9 款官方原图）
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {OFFICIAL_SKINS.map((preset) => {
                const equipped =
                  active.skinDataUrl === preset.textureUrl ||
                  (!active.skinDataUrl && preset.id === (active.skinModel === "slim" ? "alex" : "steve"));
                return (
                  <div
                    key={preset.id}
                    onClick={() => {
                      onUpdateAccountSkin(active.id, {
                        skinDataUrl: preset.textureUrl,
                        skinModel: preset.model,
                      });
                      onNotify(`已切换官方皮肤：${preset.name}`);
                    }}
                    className={cn(
                      "h-60 border bg-[var(--bg-panel)] flex flex-col items-center justify-between p-3 cursor-pointer transition-all relative",
                      equipped
                        ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                        : "border-[var(--border-hairline)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {equipped && (
                      <span className="absolute top-2 right-2 px-1.5 py-0.5 bg-[var(--signal)] text-[var(--signal-ink)] font-mono-tech text-[9px] font-bold">
                        USING
                      </span>
                    )}
                    <div className="flex-1 flex items-center justify-center overflow-hidden">
                      <SkinViewer3D
                        width={150}
                        height={175}
                        skinDataUrl={preset.textureUrl}
                        model={preset.model}
                        animate={false}
                        autoRotate={false}
                        interactive={false}
                        zoom={0.95}
                      />
                    </div>
                    <div className="w-full flex items-center justify-between text-xs pt-1 border-t border-[var(--border-hairline)]">
                      <span className="font-bold">{preset.name}</span>
                      <span className="font-mono-tech text-[10px] text-[var(--text-muted)] uppercase">
                        {preset.model}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Right View 3: Account Roster & Login */}
        {subPanel !== "edit" && subPanel !== "armor" && rightTab === "accounts" && (
          <div className="space-y-4">
            <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] divide-y divide-[var(--border-hairline)]">
              {accounts.length === 0 ? (
                <div className="p-8 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                  NO ACCOUNTS // 尚未添加账号，请在下方登录微软正版或创建离线账号
                </div>
              ) : (
                accounts.map((acc) => {
                  const selected = acc.id === active.id;
                  return (
                    <div
                      key={acc.id}
                      onClick={() => onSelectAccount(acc.id)}
                      className={cn(
                        "p-3.5 flex items-center justify-between cursor-pointer transition-colors relative",
                        selected ? "bg-[var(--signal-soft)]" : "hover:bg-[var(--bg-hover)]"
                      )}
                    >
                      {selected && (
                        <span className="absolute left-0 inset-y-0 w-[3px] bg-[var(--signal)]" />
                      )}
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 border border-white/20 bg-emerald-600/30 flex items-center justify-center font-mono-tech text-xs font-bold">
                          {acc.username.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-bold">{acc.username}</div>
                          <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
                            {acc.type === "microsoft"
                              ? "MICROSOFT OAUTH2 // 正版验证"
                              : acc.type === "authlib"
                              ? `AUTHLIB-INJECTOR // ${acc.serverName}`
                              : "LOCAL // 离线模式"}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <span className="font-mono-tech text-[11px] font-bold flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> ACTIVE
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
              <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                ADD_CREDENTIAL // 添加认证账号
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  disabled={msLoading}
                  onClick={async () => {
                    setMsLoading(true);
                    try {
                      const info = await invokeStartMsDeviceLogin();
                      if (info) {
                        setMsDeviceCode(info);
                        onNotify(`已获取微软设备码：${info.user_code}`);
                      } else {
                        onNotify("请在原生桌面窗口 (lumina-launcher.exe) 中发起微软正版登录");
                      }
                    } catch (err) {
                      onNotify(`请求微软登录失败：${String(err)}`);
                    } finally {
                      setMsLoading(false);
                    }
                  }}
                  className="h-10 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {msLoading ? "请求设备码中..." : "微软正版登录"}
                </button>
                <button
                  onClick={() => onNotify("外置登录 (LittleSkin / Authlib-Injector) 配置")}
                  className="h-10 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  外置登录 (LittleSkin)
                </button>
              </div>
              {msDeviceCode && (
                <div className="p-3.5 border border-[var(--signal)] bg-[var(--bg-canvas)] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">
                      MICROSOFT OAUTH2 DEVICE CODE // 请在浏览器输入下方代码
                    </div>
                    <div className="text-lg font-mono-tech font-extrabold tracking-widest mt-0.5">
                      {msDeviceCode.user_code}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(msDeviceCode.user_code);
                        onNotify(`已复制设备码：${msDeviceCode.user_code}`);
                      }}
                      className="h-8 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs cursor-pointer"
                    >
                      复制代码
                    </button>
                    <a
                      href={msDeviceCode.verification_uri}
                      target="_blank"
                      rel="noreferrer"
                      className="h-8 px-3 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center"
                    >
                      前往验证页面
                    </a>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={offlineName}
                  onChange={(e) => setOfflineName(e.target.value)}
                  placeholder="输入离线用户名..."
                  className="flex-1 h-9 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
                />
                <button
                  onClick={() => {
                    if (!offlineName.trim()) return;
                    onAddOfflineAccount(offlineName.trim());
                    setOfflineName("");
                  }}
                  className="h-9 px-3.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  创建离线
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
