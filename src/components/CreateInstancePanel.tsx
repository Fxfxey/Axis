import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  FolderOpen,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { LoaderType } from "@/data/mockData";
import {
  defaultIconForLoader,
  McPixelIcon,
  PRESET_ICONS,
  PresetIconId,
} from "@/components/McIcons";
import {
  fetchLoaderVersions,
  fetchMinecraftVersions,
  McVersionCategory,
  McVersionItem,
} from "@/services/launcherApi";
import { cn } from "@/lib/utils";

export interface CreateInstancePayload {
  name: string;
  mcVersion: string;
  loader: LoaderType;
  loaderVersion: string;
  gameDirMode: "isolated" | "external";
  externalDirPath?: string;
  iconDataUrl?: string;
  presetIcon?: PresetIconId;
}

interface CreateInstancePanelProps {
  mirror: string;
  onClose: () => void;
  onCreate: (payload: CreateInstancePayload) => void;
}

const VERSION_TABS: { id: McVersionCategory; label: string }[] = [
  { id: "release", label: "正式版" },
  { id: "snapshot", label: "快照版" },
  { id: "april_fools", label: "愚人节版" },
  { id: "old", label: "远古版" },
];

const ALL_LOADERS: { id: LoaderType; label: string }[] = [
  { id: "Vanilla", label: "None" },
  { id: "Fabric", label: "Fabric" },
  { id: "NeoForge", label: "NeoForge" },
  { id: "Forge", label: "Forge" },
  { id: "Quilt", label: "Quilt" },
  { id: "OptiFine", label: "OptiFine" },
  { id: "Cleanroom", label: "Cleanroom" },
  { id: "LiteLoader", label: "LiteLoader" },
  { id: "Legacy Fabric", label: "Legacy Fabric" },
  { id: "Babric", label: "Babric" },
];

function isLoaderCompatible(mcVersion: string, loader: LoaderType): boolean {
  if (loader === "Vanilla") return true;
  if (loader === "Babric") return mcVersion === "b1.7.3";
  if (loader === "Cleanroom") return mcVersion === "1.12.2";
  if (loader === "LiteLoader") {
    return /^1\.(5|6|7|8|9|10|11|12)(\.|$)/.test(mcVersion);
  }
  if (loader === "Legacy Fabric") {
    return /^1\.(3|4|5|6|7|8|9|10|11|12|13)(\.|$)/.test(mcVersion);
  }
  if (loader === "NeoForge") {
    // 1.20.1+ or 26.x+
    return /^1\.(20\.[1-9]|2[1-9])|^[2-9]\d\./.test(mcVersion);
  }
  if (loader === "Fabric" || loader === "Quilt") {
    return !/^1\.(0|1|2|3|4|5|6|7|8|9|10|11|12|13)(\.|$)|^(a|b|c|rd-|inf-)/.test(mcVersion);
  }
  return true;
}

export function CreateInstancePanel({
  mirror,
  onClose,
  onCreate,
}: CreateInstancePanelProps) {
  const [name, setName] = useState("");
  const [iconDataUrl, setIconDataUrl] = useState<string | undefined>(undefined);
  const [presetIcon, setPresetIcon] = useState<PresetIconId | undefined>(undefined);
  const [gameDirMode, setGameDirMode] = useState<"isolated" | "external">("isolated");
  const [externalDirPath, setExternalDirPath] = useState("E:\\Game Tools\\HMCL\\.minecraft");

  const [versionCat, setVersionCat] = useState<McVersionCategory>("release");
  const [versionSearch, setVersionSearch] = useState("");
  const [allVersions, setAllVersions] = useState<McVersionItem[]>([]);
  const [selectedVersion, setSelectedVersion] = useState("1.21.4");
  const [loadingVersions, setLoadingVersions] = useState(true);
  const [sourceLabel, setSourceLabel] = useState("同步中...");

  const [loader, setLoader] = useState<LoaderType>("Vanilla");
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [selectedLoaderVersion, setSelectedLoaderVersion] = useState("Latest");
  const [loadingLoaderVer, setLoadingLoaderVer] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadVersions = async () => {
    setLoadingVersions(true);
    const res = await fetchMinecraftVersions(mirror);
    setAllVersions(res.versions);
    setSelectedVersion(res.latestRelease);
    setSourceLabel(`${res.sourceLabel} · 共 ${res.versions.length} 个版本`);
    setLoadingVersions(false);
  };

  useEffect(() => {
    loadVersions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirror]);

  const counts = useMemo(() => {
    const map: Record<McVersionCategory, number> = {
      release: 0,
      snapshot: 0,
      april_fools: 0,
      old: 0,
    };
    for (const v of allVersions) {
      map[v.category] = (map[v.category] ?? 0) + 1;
    }
    return map;
  }, [allVersions]);

  const filteredVersions = useMemo(() => {
    const kw = versionSearch.trim().toLowerCase();
    return allVersions.filter((v) => {
      if (v.category !== versionCat) return false;
      if (kw && !v.id.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [allVersions, versionCat, versionSearch]);

  // Keep selectedVersion valid when switching category
  useEffect(() => {
    if (
      filteredVersions.length > 0 &&
      !filteredVersions.some((v) => v.id === selectedVersion)
    ) {
      setSelectedVersion(filteredVersions[0].id);
    }
  }, [filteredVersions, selectedVersion]);

  // Reset incompatible loader if MC version changed
  useEffect(() => {
    if (!isLoaderCompatible(selectedVersion, loader)) {
      setLoader("Vanilla");
    }
  }, [selectedVersion, loader]);

  // Fetch real Fabric / Quilt / NeoForge / Forge loader versions when selected
  useEffect(() => {
    if (!["Fabric", "Quilt", "NeoForge", "Forge"].includes(loader)) {
      setLoaderVersions([]);
      setSelectedLoaderVersion(loader === "Vanilla" ? "-" : "Latest");
      return;
    }
    let cancelled = false;
    setLoadingLoaderVer(true);
    fetchLoaderVersions(selectedVersion, loader, mirror).then((list) => {
      if (cancelled) return;
      setLoaderVersions(list);
      setSelectedLoaderVersion(list[0] ?? "Latest");
      setLoadingLoaderVer(false);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedVersion, loader, mirror]);

  const defaultName = `${selectedVersion}-${loader}`;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setIconDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = () => {
    onCreate({
      name: name.trim() || defaultName,
      mcVersion: selectedVersion,
      loader,
      loaderVersion: selectedLoaderVersion,
      gameDirMode,
      externalDirPath: gameDirMode === "external" ? externalDirPath.trim() : undefined,
      iconDataUrl,
      presetIcon,
    });
  };

  return (
    <div className="border border-[var(--signal)] bg-[var(--bg-panel)] shadow-2xl">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-2 h-2 bg-[var(--signal)]" />
          <span className="text-sm font-extrabold tracking-tight">创建实例</span>
          <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
            // NEW_INSTANCE_DEPLOY
          </span>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          aria-label="关闭创建面板"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Icon + Name + Game Directory */}
        <div className="lg:col-span-5 space-y-5">
          {/* Icon Picker */}
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 shrink-0 border border-[var(--border-strong)] bg-[var(--bg-canvas)] flex items-center justify-center overflow-hidden relative">
              {iconDataUrl ? (
                <img src={iconDataUrl} alt="实例图标" className="w-full h-full object-cover" />
              ) : (
                <McPixelIcon
                  iconId={presetIcon ?? defaultIconForLoader(loader)}
                  size={48}
                />
              )}
            </div>

            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                选择图标
              </button>
              <button
                onClick={() => {
                  setIconDataUrl(undefined);
                  setPresetIcon(undefined);
                }}
                disabled={!iconDataUrl && !presetIcon}
                className="h-7 px-3 border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40 flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                还原默认
              </button>
            </div>
          </div>

          {/* Quick Pixel Icon Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {PRESET_ICONS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.label}
                onClick={() => {
                  setIconDataUrl(undefined);
                  setPresetIcon(p.id);
                }}
                className={cn(
                  "w-8 h-8 border flex items-center justify-center cursor-pointer transition-colors",
                  !iconDataUrl && (presetIcon ?? defaultIconForLoader(loader)) === p.id
                    ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                )}
              >
                <McPixelIcon iconId={p.id} size={22} />
              </button>
            ))}
          </div>

          {/* Instance Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold block">名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={defaultName}
              className="w-full h-9.5 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
            />
            <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">
              留空将自动命名为：{defaultName}
            </div>
          </div>

          {/* Game Directory */}
          <div className="space-y-2">
            <label className="text-xs font-bold block">游戏目录</label>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setGameDirMode("isolated")}
                className={cn(
                  "w-full px-3 py-2.5 border text-left flex items-center gap-2.5 text-xs transition-colors cursor-pointer",
                  gameDirMode === "isolated"
                    ? "border-[var(--signal)] bg-[var(--signal-soft)] font-semibold"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
                )}
              >
                <span
                  className={cn(
                    "w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0",
                    gameDirMode === "isolated" ? "border-[var(--signal)]" : "border-[var(--border-strong)]"
                  )}
                >
                  {gameDirMode === "isolated" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--signal)]" />
                  )}
                </span>
                <span>Lumina 独立隔离目录 (.lumina/instances)</span>
              </button>

              <div
                onClick={() => setGameDirMode("external")}
                className={cn(
                  "w-full px-3 py-2.5 border text-left space-y-2 transition-colors cursor-pointer",
                  gameDirMode === "external"
                    ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                )}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <span
                    className={cn(
                      "w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0",
                      gameDirMode === "external"
                        ? "border-[var(--signal)]"
                        : "border-[var(--border-strong)]"
                    )}
                  >
                    {gameDirMode === "external" && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--signal)]" />
                    )}
                  </span>
                  <span className="font-medium flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    挂载外部 .minecraft 目录
                  </span>
                </div>
                {gameDirMode === "external" && (
                  <input
                    type="text"
                    value={externalDirPath}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setExternalDirPath(e.target.value)}
                    className="w-full h-8 px-2.5 text-[11px] font-mono-tech bg-[var(--bg-panel)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
                  />
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Game Version (4 Categories + Search + Full List) & Loader Matrix */}
        <div className="lg:col-span-7 space-y-5">
          {/* Game Version Section */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold">游戏版本</label>
              <div className="flex items-center gap-2">
                <span className="font-mono-tech text-[10px] text-emerald-400">
                  {loadingVersions ? "拉取中..." : sourceLabel}
                </span>
                <button
                  type="button"
                  onClick={loadVersions}
                  className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="重新拉取版本清单"
                >
                  <RefreshCw className={cn("w-3 h-3", loadingVersions && "animate-spin")} />
                </button>
              </div>
            </div>

            {/* 4 Category Chips (Release / Snapshot / April Fools / Old) */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {VERSION_TABS.map((t) => {
                const active = versionCat === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setVersionCat(t.id)}
                    className={cn(
                      "h-8 px-3 border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer",
                      active
                        ? "border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    <span>{t.label}</span>
                    <span className="font-mono-tech text-[10px] opacity-75">
                      ({counts[t.id]})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search + Full Version Select */}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <div className="sm:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={versionSearch}
                  onChange={(e) => setVersionSearch(e.target.value)}
                  placeholder="快速过滤，如 1.20.1"
                  className="w-full h-9.5 pl-8 pr-2.5 text-xs font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
                />
              </div>

              <select
                value={selectedVersion}
                onChange={(e) => setSelectedVersion(e.target.value)}
                disabled={loadingVersions}
                className="sm:col-span-3 h-9.5 px-3 text-xs font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
              >
                {filteredVersions.length > 0 ? (
                  filteredVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.id} ({v.releaseTime.slice(0, 10)})
                    </option>
                  ))
                ) : (
                  <option value={selectedVersion}>{selectedVersion}</option>
                )}
              </select>
            </div>
          </div>

          {/* Loader Matrix (Inspired by Axolotl Launcher) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold">加载器</label>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                自动过滤与 {selectedVersion} 兼容的加载器
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {ALL_LOADERS.map((item) => {
                const compatible = isLoaderCompatible(selectedVersion, item.id);
                const active = loader === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!compatible}
                    onClick={() => setLoader(item.id)}
                    className={cn(
                      "h-8.5 px-3 border text-xs font-medium flex items-center gap-1.5 transition-colors",
                      !compatible
                        ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)]/40 text-[var(--text-muted)] opacity-35 cursor-not-allowed"
                        : active
                        ? "border-[var(--signal)] bg-[var(--signal)] text-[var(--signal-ink)] font-bold cursor-pointer"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                    )}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Loader Version Selector (Live for Fabric / Quilt) */}
            {loader !== "Vanilla" && (
              <div className="pt-1 flex items-center gap-3">
                <span className="text-[11px] font-mono-tech text-[var(--text-muted)] shrink-0">
                  {loader.toUpperCase()} 版本:
                </span>
                {loadingLoaderVer ? (
                  <span className="text-xs font-mono-tech text-[var(--text-muted)] flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> 获取可用版本...
                  </span>
                ) : loaderVersions.length > 0 ? (
                  <select
                    value={selectedLoaderVersion}
                    onChange={(e) => setSelectedLoaderVersion(e.target.value)}
                    className="h-8 px-2.5 text-xs font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                  >
                    {loaderVersions.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-mono-tech text-[var(--text-secondary)]">
                    自动匹配最新稳定版 (Latest)
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          返回
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="h-9 px-5 chamfer-sm bg-[var(--signal)] hover:brightness-95 text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          创建实例
        </button>
      </div>
    </div>
  );
}
