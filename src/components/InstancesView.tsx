import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowLeft,
  Check,
  Copy,
  FolderInput,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  Package,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sliders,
  Trash2,
  Upload,
} from "lucide-react";
import { InstanceItem, JavaRuntime, ScreenshotItem } from "@/data/mockData";
import {
  CreateInstancePanel,
  CreateInstancePayload,
} from "@/components/CreateInstancePanel";
import {
  defaultIconForLoader,
  InstanceEmblem,
  McPixelIcon,
  PRESET_ICONS,
} from "@/components/McIcons";
import {
  ImportedDotMcVersion,
  invokeOpenLocalFolder,
  invokeScanDotMinecraft,
  resolveLocalAssetUrl,
} from "@/services/launcherApi";
import { cn } from "@/lib/utils";

interface InstancesViewProps {
  instances: InstanceItem[];
  javas: JavaRuntime[];
  mirror: string;
  detailInstanceId: string | null;
  onOpenDetail: (id: string | null) => void;
  onSelectAndLaunch: (id: string) => void;
  onToggleMod: (instanceId: string, modId: string) => void;
  onUpdateMod: (instanceId: string, modId: string) => void;
  onDeleteMod: (instanceId: string, modId: string) => void;
  onImportLocalMods: (instanceId: string, files: FileList | File[]) => void;
  onCheckModUpdates: (instanceId: string) => Promise<void>;
  onRefreshInstanceDisk: (instanceId: string) => Promise<void>;
  onBackupSave: (instanceId: string, folderName: string) => Promise<void>;
  onUpdateInstance: (instanceId: string, patch: Partial<InstanceItem>) => void;
  onDuplicateInstance: (instanceId: string) => void;
  onDeleteInstance: (instanceId: string, deleteFiles: boolean) => void;
  onCreateInstance: (payload: CreateInstancePayload) => void;
  onImportDotMc: (items: ImportedDotMcVersion[]) => void;
  onImportModpackFile: (file: File) => void;
  onNotify: (msg: string) => void;
  screenshots: ScreenshotItem[];
}

export function InstancesView({
  instances,
  javas,
  mirror,
  detailInstanceId,
  onOpenDetail,
  onSelectAndLaunch,
  onToggleMod,
  onUpdateMod,
  onDeleteMod,
  onImportLocalMods,
  onCheckModUpdates,
  onRefreshInstanceDisk,
  onBackupSave,
  onUpdateInstance,
  onDuplicateInstance,
  onDeleteInstance,
  onCreateInstance,
  onImportDotMc,
  onImportModpackFile,
  onNotify,
  screenshots,
}: InstancesViewProps) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [detailTab, setDetailTab] = useState<
    "overview" | "mods" | "saves" | "screenshots" | "settings"
  >("overview");
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [dotMcPath, setDotMcPath] = useState("E:\\Game Tools\\HMCL\\.minecraft");
  const [scanningDotMc, setScanningDotMc] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteLocalFiles, setDeleteLocalFiles] = useState(false);
  const [syncingDisk, setSyncingDisk] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [backingUpSave, setBackingUpSave] = useState<string | null>(null);
  const [modDragOver, setModDragOver] = useState(false);
  const [modSearch, setModSearch] = useState("");
  const [modDisplayLimit, setModDisplayLimit] = useState(60);
  const scannedInSessionRef = useRef<Set<string>>(new Set());
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const modFileInputRef = useRef<HTMLInputElement | null>(null);
  const modpackInputRef = useRef<HTMLInputElement | null>(null);

  const detailInstance = instances.find((i) => i.id === detailInstanceId) ?? null;

  // Reset to lightweight overview tab when switching instances (zero disk scan lag on open)
  useEffect(() => {
    setDetailTab("overview");
    setModSearch("");
    setModDisplayLimit(60);
  }, [detailInstanceId]);

  // Lazy-scan disk only when entering Mods or Saves tab AND not yet scanned/cached
  useEffect(() => {
    if (!detailInstance) return;
    if (detailTab !== "mods" && detailTab !== "saves") return;
    const alreadyScanned = scannedInSessionRef.current.has(detailInstance.id);
    const hasCachedMods = detailInstance.mods.length > 0;
    if (alreadyScanned || (detailTab === "mods" && hasCachedMods)) return;
    scannedInSessionRef.current.add(detailInstance.id);
    setSyncingDisk(true);
    onRefreshInstanceDisk(detailInstance.id).finally(() => setSyncingDisk(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailInstance?.id, detailTab]);

  const filteredMods = useMemo(() => {
    if (!detailInstance) return [];
    const kw = modSearch.trim().toLowerCase();
    if (!kw) return detailInstance.mods;
    return detailInstance.mods.filter(
      (m) =>
        m.name.toLowerCase().includes(kw) ||
        (m.filename?.toLowerCase().includes(kw) ?? false) ||
        m.author.toLowerCase().includes(kw)
    );
  }, [detailInstance, modSearch]);

  // Drill-down Instance Dossier (Zero Nested Modals)
  if (detailInstance) {
    const instScreenshots = screenshots.filter((s) => s.instanceId === detailInstance.id);
    const updatableMods = detailInstance.mods.filter((m) => m.hasUpdate);

    return (
      <div className="space-y-4 pb-8">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => onOpenDetail(null)}
            className="h-8.5 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回实例库
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                const path =
                  detailInstance.externalDirPath ||
                  `.lumina/instances/${detailInstance.id}`;
                const opened = await invokeOpenLocalFolder(path);
                if (!opened) onNotify(`实例目录：${path}（原生桌面窗口可直接打开）`);
              }}
              className="h-8.5 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              打开目录
            </button>
            <button
              onClick={() => onSelectAndLaunch(detailInstance.id)}
              className="h-8.5 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              启动此实例
            </button>
          </div>
        </div>

        {/* Instance Banner */}
        <div
          className="relative border border-[var(--border-strong)] p-5 overflow-hidden"
          style={{ backgroundImage: detailInstance.bannerGradient }}
        >
          <div className="absolute inset-0 bg-[#090a0c]/65 pointer-events-none" />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <InstanceEmblem
                iconDataUrl={detailInstance.iconDataUrl}
                presetIcon={detailInstance.presetIcon}
                loader={detailInstance.loader}
                size={56}
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 bg-[var(--signal)] text-[var(--signal-ink)] font-mono-tech text-[10px] font-bold">
                    {detailInstance.mcVersion} // {detailInstance.loader.toUpperCase()}
                  </span>
                  <span className="text-[11px] text-zinc-300 font-mono-tech">
                    {detailInstance.javaVersion}
                  </span>
                </div>
                <h1 className="text-2xl font-extrabold text-white mt-1.5">{detailInstance.name}</h1>
                <p className="text-xs text-zinc-300 mt-0.5">{detailInstance.description}</p>
              </div>
            </div>
            <div className="font-mono-tech text-xs text-zinc-200 border border-white/15 bg-black/45 px-3.5 py-2 shrink-0">
              RAM ALLOC: {detailInstance.memoryMb / 1024} GB │ {detailInstance.modCount} MODS
            </div>
          </div>
          <div className="ef-tricolor-strip absolute inset-x-0 bottom-0 z-10" />
        </div>

        {/* Architectural Inline Tabs */}
        <div className="flex items-center border-b border-[var(--border-hairline)] overflow-x-auto lumina-scroll">
          {[
            { id: "overview" as const, label: "实例概览", icon: LayoutGrid },
            { id: "mods" as const, label: `Mod 槽位 (${detailInstance.mods.length || detailInstance.modCount})`, icon: Package },
            { id: "saves" as const, label: `世界存档 (${detailInstance.saves.length})`, icon: Globe },
            { id: "screenshots" as const, label: `影像 (${instScreenshots.length})`, icon: ImageIcon },
            { id: "settings" as const, label: "实例管理与设置", icon: Sliders },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = detailTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setDetailTab(tab.id)}
                className={cn(
                  "relative h-10 px-4 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer shrink-0",
                  active
                    ? "text-[var(--text-primary)] bg-[var(--signal-soft)] font-bold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[var(--trace)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Fast Zero-IO Overview Tab */}
        {detailTab === "overview" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-4">
              <div>
                <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
                  OVERVIEW // 实例配置摘要
                </div>
                <h2 className="text-sm font-bold mt-0.5">运行参数与目录</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">游戏版本</div>
                  <div className="text-sm font-mono-tech font-bold mt-1">{detailInstance.mcVersion}</div>
                </div>
                <div className="p-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">加载器</div>
                  <div className="text-sm font-mono-tech font-bold mt-1">{detailInstance.loader}</div>
                </div>
                <div className="p-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">分配内存</div>
                  <div className="text-sm font-mono-tech font-bold mt-1">{detailInstance.memoryMb / 1024} GB</div>
                </div>
                <div className="p-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">已识别模组</div>
                  <div className="text-sm font-mono-tech font-bold mt-1">
                    {detailInstance.mods.length || detailInstance.modCount} 个
                  </div>
                </div>
              </div>
              <div className="p-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs space-y-1">
                <div className="text-[10px] font-mono-tech text-[var(--text-muted)]">实例目录路径</div>
                <div className="font-mono-tech text-[11px] break-all text-[var(--text-secondary)]">
                  {detailInstance.externalDirPath || `.lumina/instances/${detailInstance.id}`}
                </div>
              </div>
            </div>

            <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
                  QUICK_ACTIONS // 快捷入口
                </div>
                <h2 className="text-sm font-bold mt-0.5">内容与管理</h2>
              </div>
              <div className="space-y-2">
                <button
                  onClick={() => setDetailTab("mods")}
                  className="w-full h-9 px-3 border border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Package className="w-3.5 h-3.5" /> 管理本地模组
                  </span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {detailInstance.mods.length || detailInstance.modCount}
                  </span>
                </button>
                <button
                  onClick={() => setDetailTab("saves")}
                  className="w-full h-9 px-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5" /> 世界存档与备份
                  </span>
                  <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                    {detailInstance.saves.length}
                  </span>
                </button>
                <button
                  onClick={() => setDetailTab("settings")}
                  className="w-full h-9 px-3 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sliders className="w-3.5 h-3.5" /> 内存 / Java / 图标设置
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mods List with Physical Industrial Switches + Drag-Drop + Real SHA1 Update */}
        {detailTab === "mods" && (
          <div
            className={cn(
              "space-y-3 transition-colors",
              modDragOver && "ring-2 ring-[var(--trace)] bg-[var(--signal-soft)]/30 p-2"
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setModDragOver(true);
            }}
            onDragLeave={() => setModDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setModDragOver(false);
              if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                onImportLocalMods(detailInstance.id, e.dataTransfer.files);
              }
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modSearch}
                  onChange={(e) => {
                    setModSearch(e.target.value);
                    setModDisplayLimit(60);
                  }}
                  placeholder={`筛选模组名 / 文件名 / 作者（共 ${detailInstance.mods.length} 个）...`}
                  className="w-full h-8 pl-8 pr-3 text-xs bg-[var(--bg-panel)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--trace)]"
                />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  ref={modFileInputRef}
                  type="file"
                  accept=".jar"
                  multiple
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onImportLocalMods(detailInstance.id, e.target.files);
                      e.target.value = "";
                    }
                  }}
                  className="hidden"
                />
                <button
                  onClick={() => modFileInputRef.current?.click()}
                  className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  导入 .jar
                </button>
                <button
                  onClick={() => {
                    setSyncingDisk(true);
                    onRefreshInstanceDisk(detailInstance.id).finally(() => setSyncingDisk(false));
                  }}
                  disabled={syncingDisk}
                  className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", syncingDisk && "animate-spin")} />
                  扫描磁盘
                </button>
                <button
                  onClick={() => {
                    setCheckingUpdates(true);
                    onCheckModUpdates(detailInstance.id).finally(() => setCheckingUpdates(false));
                  }}
                  disabled={checkingUpdates || detailInstance.mods.length === 0}
                  className="h-8 px-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {checkingUpdates ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  检查更新
                </button>
                {updatableMods.length > 0 && (
                  <button
                    onClick={() =>
                      updatableMods.forEach((m) => onUpdateMod(detailInstance.id, m.id))
                    }
                    className="h-8 px-3 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    一键更新 {updatableMods.length} 项
                  </button>
                )}
              </div>
            </div>

            {detailInstance.mods.length === 0 ? (
              <div className="p-10 text-center border border-[var(--border-hairline)] bg-[var(--bg-panel)] ef-hatch space-y-2">
                <div className="text-xs font-mono-tech text-[var(--text-muted)]">
                  EMPTY SLOTS // 当前实例未装载模组
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  可将本地 `.jar` 模组文件直接拖放到此处安装，或前往「03 资源中心」下载
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] divide-y divide-[var(--border-hairline)]">
                  {filteredMods.slice(0, modDisplayLimit).map((mod) => (
                    <div
                      key={mod.id}
                      className={cn(
                        "p-3.5 flex items-center justify-between gap-4 transition-opacity",
                        !mod.enabled && "opacity-55"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold">{mod.name}</span>
                          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                            v{mod.version}
                          </span>
                          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 border border-[var(--border-hairline)] text-[var(--text-muted)]">
                            {mod.source.toUpperCase()}
                          </span>
                          {mod.sizeBytes ? (
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              {mod.sizeBytes >= 1048576
                                ? `${(mod.sizeBytes / 1048576).toFixed(2)} MB`
                                : `${Math.max(1, Math.round(mod.sizeBytes / 1024))} KB`}
                            </span>
                          ) : null}
                          {mod.dependencies?.map((dep) => (
                            <span
                              key={dep}
                              className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--signal-soft)] text-[var(--text-primary)]"
                            >
                              REQ:{dep}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-[var(--text-muted)] mt-1 truncate">
                          {mod.description ? `${mod.description} · ` : ""}by {mod.author}
                          {mod.filename ? ` · ${mod.filename}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {mod.hasUpdate && mod.latestVersion && (
                          <button
                            onClick={() => onUpdateMod(detailInstance.id, mod.id)}
                            className="h-7 px-2.5 border border-[var(--trace)] text-[11px] font-mono-tech hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] transition-colors cursor-pointer"
                          >
                            ↑ {mod.latestVersion}
                          </button>
                        )}
                        {/* High-Contrast Physical Industrial Toggle Switch (Clear in both Light & Dark modes) */}
                        <button
                          onClick={() => onToggleMod(detailInstance.id, mod.id)}
                          className={cn(
                            "w-11 h-5.5 border transition-colors p-0.5 cursor-pointer flex items-center",
                            mod.enabled
                              ? "border-[var(--trace)] bg-[var(--signal)] justify-end"
                              : "border-[var(--border-strong)] bg-[var(--bg-canvas)] justify-start"
                          )}
                          aria-label={`切换 ${mod.name}`}
                        >
                          <span
                            className={cn(
                              "w-4 h-4 block transition-colors",
                              mod.enabled ? "bg-[var(--signal-ink)]" : "bg-[var(--text-muted)]"
                            )}
                          />
                        </button>
                        <button
                          onClick={() => onDeleteMod(detailInstance.id, mod.id)}
                          title={`删除 ${mod.name}`}
                          aria-label={`删除 ${mod.name}`}
                          className="w-7 h-7 border border-[var(--border-hairline)] hover:border-rose-500 hover:text-rose-500 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {filteredMods.length > modDisplayLimit && (
                  <div className="flex items-center justify-center gap-3 py-2">
                    <button
                      onClick={() => setModDisplayLimit((n) => n + 100)}
                      className="h-8 px-4 border border-[var(--border-strong)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer"
                    >
                      加载更多（已显示 {modDisplayLimit} / {filteredMods.length}）
                    </button>
                    <button
                      onClick={() => setModDisplayLimit(filteredMods.length)}
                      className="h-8 px-3 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs text-[var(--text-secondary)] cursor-pointer"
                    >
                      显示全部
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Saves */}
        {detailTab === "saves" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs text-[var(--text-secondary)]">
                实时扫描实例 `saves/` 世界目录 · 支持一键 `.zip` 归档至 `backups/`
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const base =
                      detailInstance.externalDirPath ||
                      `.lumina/instances/${detailInstance.id}`;
                    const opened = await invokeOpenLocalFolder(`${base}/saves`);
                    if (!opened) onNotify(`存档目录：${base}/saves`);
                  }}
                  className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  打开 saves
                </button>
                <button
                  onClick={() => {
                    setSyncingDisk(true);
                    onRefreshInstanceDisk(detailInstance.id).finally(() => setSyncingDisk(false));
                  }}
                  disabled={syncingDisk}
                  className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", syncingDisk && "animate-spin")} />
                  重新扫描
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {detailInstance.saves.length === 0 ? (
                <div className="col-span-full p-10 text-center border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-xs font-mono-tech text-[var(--text-muted)]">
                  NO SAVES // 暂无世界存档（进入游戏创建世界后点击「重新扫描」）
                </div>
              ) : (
                detailInstance.saves.map((save) => {
                  const iconUrl = resolveLocalAssetUrl(save.iconPath);
                  const folderKey = save.folderName || save.name;
                  const isBackingUp = backingUpSave === folderKey;
                  return (
                    <div
                      key={save.id}
                      className="p-4 border border-[var(--border-hairline)] bg-[var(--bg-panel)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 shrink-0 border border-[var(--border-strong)] bg-[var(--bg-canvas)] flex items-center justify-center overflow-hidden">
                          {iconUrl ? (
                            <img src={iconUrl} alt={save.name} className="w-full h-full object-cover" />
                          ) : (
                            <Globe className="w-5 h-5 text-[var(--text-muted)]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold truncate">{save.name}</div>
                          <div className="text-xs text-[var(--text-muted)] mt-0.5">
                            {save.mode} · {save.size} · {save.lastPlayed}
                          </div>
                          <div className="text-[10px] font-mono-tech text-[var(--text-muted)] mt-0.5 truncate">
                            DIR // {folderKey}
                          </div>
                        </div>
                      </div>
                      <button
                        disabled={isBackingUp}
                        onClick={() => {
                          setBackingUpSave(folderKey);
                          onBackupSave(detailInstance.id, folderKey).finally(() =>
                            setBackingUpSave(null)
                          );
                        }}
                        className="h-8 px-3 border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {isBackingUp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Archive className="w-3.5 h-3.5" />
                        )}
                        {isBackingUp ? "压缩中..." : ".zip 备份"}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Screenshots */}
        {detailTab === "screenshots" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {instScreenshots.length === 0 ? (
              <div className="col-span-full p-10 text-center border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-xs font-mono-tech text-[var(--text-muted)]">
                NO CAPTURES // 此实例暂无截图
              </div>
            ) : (
              instScreenshots.map((shot) => {
                const imgSrc = resolveLocalAssetUrl(shot.path);
                return (
                  <div
                    key={shot.id}
                    className="aspect-video relative border border-[var(--border-hairline)] bg-[var(--bg-canvas)] overflow-hidden"
                    style={!imgSrc ? { backgroundImage: shot.gradient } : undefined}
                  >
                    {imgSrc && (
                      <img
                        src={imgSrc}
                        alt={shot.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 to-transparent">
                      <div className="text-xs font-bold text-white truncate">{shot.title}</div>
                      <div className="text-[10px] font-mono-tech text-zinc-300">
                        {shot.takenAt ? `${shot.takenAt} · ` : ""}{shot.resolution}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Full Instance Management & Settings (Inspired by Axolotl) */}
        {detailTab === "settings" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: General (Rename, Icon, Duplicate, Game Dir, Delete) */}
            <div className="lg:col-span-7 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-5">
              {/* Rename + Icon */}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex-1 min-w-[220px] space-y-2">
                  <label className="text-xs font-bold block">实例名称</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={renameDraft || detailInstance.name}
                      onFocus={() => {
                        if (!renameDraft) setRenameDraft(detailInstance.name);
                      }}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="flex-1 h-9 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--trace)]"
                    />
                    <button
                      onClick={() => {
                        const nextName = (renameDraft || detailInstance.name).trim();
                        if (!nextName) return;
                        onUpdateInstance(detailInstance.id, { name: nextName });
                        setRenameDraft("");
                        onNotify(`已重命名为：${nextName}`);
                      }}
                      className="h-9 px-3.5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      保存名称
                    </button>
                  </div>
                </div>

                {/* Custom & Preset Pixel Icon */}
                <div className="space-y-2">
                  <div className="text-xs font-bold">图标（预设像素徽章 / 自定义图片）</div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {PRESET_ICONS.map((p) => {
                      const activeIcon =
                        !detailInstance.iconDataUrl &&
                        (detailInstance.presetIcon ??
                          defaultIconForLoader(detailInstance.loader)) === p.id;
                      return (
                        <button
                          key={p.id}
                          onClick={() => {
                            onUpdateInstance(detailInstance.id, {
                              iconDataUrl: undefined,
                              presetIcon: p.id,
                            });
                            onNotify(`已切换图标为：${p.label}`);
                          }}
                          title={p.label}
                          className={cn(
                            "w-10 h-10 border flex items-center justify-center cursor-pointer transition-colors",
                            activeIcon
                              ? "border-[var(--trace)] bg-[var(--signal-soft)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                          )}
                        >
                          <McPixelIcon iconId={p.id} size={28} />
                        </button>
                      );
                    })}
                    <input
                      ref={iconInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === "string") {
                            onUpdateInstance(detailInstance.id, {
                              iconDataUrl: reader.result,
                            });
                            onNotify("已更新自定义实例图标");
                          }
                        };
                        reader.readAsDataURL(f);
                      }}
                      className="hidden"
                    />
                    <button
                      onClick={() => iconInputRef.current?.click()}
                      className="h-10 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" /> 上传图片
                    </button>
                  </div>
                </div>
              </div>

              {/* Duplicate Instance */}
              <div className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold">复制实例</div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    创建此实例的独立副本配置（保留版本、加载器与模组清单）
                  </div>
                </div>
                <button
                  onClick={() => onDuplicateInstance(detailInstance.id)}
                  className="h-8.5 px-3.5 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制副本
                </button>
              </div>

              {/* Game Directory Info */}
              <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold">游戏目录</div>
                  <button
                    onClick={async () => {
                      const path =
                        detailInstance.externalDirPath ||
                        `.lumina/instances/${detailInstance.id}`;
                      const opened = await invokeOpenLocalFolder(path);
                      if (!opened) onNotify(`目录：${path}`);
                    }}
                    className="h-7 px-2.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" /> 打开目录
                  </button>
                </div>
                <div className="p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] font-mono-tech text-[11px] text-[var(--text-secondary)] break-all">
                  {detailInstance.externalDirPath || `.lumina\\instances\\${detailInstance.id}`}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {detailInstance.externalDirPath
                    ? "此实例挂载外部 .minecraft 目录，文件在原位置管理。"
                    : "此实例使用 Lumina 独立隔离目录，assets 与 libraries 全局共享。"}
                </div>
              </div>

              {/* Delete Instance Danger Zone */}
              <div className="pt-4 border-t border-rose-500/25 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold text-rose-400">删除实例</div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {detailInstance.externalDirPath
                        ? "外部挂载实例仅从启动器列表移除，不会删除你的原目录文件"
                        : "从启动器移除实例，并可选择是否清理本地隔离目录"}
                    </div>
                  </div>
                  {!confirmDelete && (
                    <button
                      onClick={() => setConfirmDelete(true)}
                      className="h-8.5 px-3.5 border border-rose-500/50 text-rose-400 hover:bg-rose-500/15 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      删除实例
                    </button>
                  )}
                </div>

                {confirmDelete && (
                  <div className="p-3.5 bg-rose-500/10 border border-rose-500/40 space-y-3">
                    <div className="text-xs font-bold text-rose-300">
                      确认删除实例「{detailInstance.name}」？此操作不可撤销。
                    </div>
                    {!detailInstance.externalDirPath && (
                      <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={deleteLocalFiles}
                          onChange={(e) => setDeleteLocalFiles(e.target.checked)}
                        />
                        同时彻底删除磁盘上的 `.lumina\instances\{detailInstance.id}` 目录
                      </label>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => {
                          setConfirmDelete(false);
                          setDeleteLocalFiles(false);
                        }}
                        className="h-8 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-xs cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        onClick={() => {
                          onDeleteInstance(
                            detailInstance.id,
                            !detailInstance.externalDirPath && deleteLocalFiles
                          );
                          setConfirmDelete(false);
                          setDeleteLocalFiles(false);
                        }}
                        className="h-8 px-4 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                      >
                        确认删除
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Java & Memory */}
            <div className="lg:col-span-5 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-5 h-fit">
              <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
                JAVA & MEMORY // 运行时与内存
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold">最大内存分配 (JVM -Xmx)</span>
                  <span className="font-mono-tech font-bold">
                    {detailInstance.memoryMb} MB ({(detailInstance.memoryMb / 1024).toFixed(1)} GB)
                  </span>
                </div>
                <input
                  type="range"
                  min={2048}
                  max={16384}
                  step={512}
                  value={detailInstance.memoryMb}
                  onChange={(e) =>
                    onUpdateInstance(detailInstance.id, {
                      memoryMb: Number(e.target.value),
                    })
                  }
                  className="w-full cursor-pointer"
                />
              </div>

              <div className="space-y-2 pt-3 border-t border-[var(--border-hairline)]">
                <label className="text-xs font-bold block">指定 Java 运行时</label>
                <select
                  value={detailInstance.javaPath ?? ""}
                  onChange={(e) => {
                    const selectedPath = e.target.value || undefined;
                    const found = javas.find((j) => j.path === selectedPath);
                    onUpdateInstance(detailInstance.id, {
                      javaPath: selectedPath,
                      javaVersion: found ? found.version : "自动匹配",
                    });
                    onNotify(found ? `已切换 Java：${found.version}` : "已恢复自动匹配 Java");
                  }}
                  className="w-full h-9 px-2.5 text-xs font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border-hairline)]"
                >
                  <option value="">自动匹配本机最高可用 Java</option>
                  {javas
                    .filter((j) => j.installed)
                    .map((j) => (
                      <option key={j.id} value={j.path}>
                        {j.version} ({j.path})
                      </option>
                    ))}
                </select>
                <div className="text-[11px] text-[var(--text-muted)]">
                  提示：Minecraft 1.20.1 整合包（如 BMC4）通常需要 Java 17 或 21；1.16.5 及以下需要 Java 8。
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Instance Library Overview
  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
            02 // INSTANCE CARTRIDGE BAY
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">实例库</h1>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
            <button
              onClick={() => setViewMode("grid")}
              className={cn(
                "p-2 cursor-pointer transition-colors",
                viewMode === "grid"
                  ? "bg-[var(--signal)] text-[var(--signal-ink)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
              title="卡带网格"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              className={cn(
                "p-2 cursor-pointer transition-colors",
                viewMode === "list"
                  ? "bg-[var(--signal)] text-[var(--signal-ink)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              )}
              title="数据列表"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            ref={modpackInputRef}
            type="file"
            accept=".mrpack,.zip"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onImportModpackFile(f);
                e.target.value = "";
              }
            }}
            className="hidden"
          />

          <button
            onClick={() => modpackInputRef.current?.click()}
            className="h-8.5 px-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            title="导入 Modrinth .mrpack 或 CurseForge .zip 整合包（也支持直接拖入窗口）"
          >
            <Archive className="w-3.5 h-3.5" />
            导入整合包
          </button>

          <button
            onClick={() => {
              setShowImportPanel((v) => !v);
              setShowCreatePanel(false);
            }}
            className="h-8.5 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <FolderInput className="w-3.5 h-3.5" />
            导入 .minecraft
          </button>

          <button
            onClick={() => {
              setShowCreatePanel((v) => !v);
              setShowImportPanel(false);
            }}
            className="h-8.5 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            新建实例
          </button>
        </div>
      </div>

      {/* Inline .minecraft Scanner & Importer */}
      {showImportPanel && (
        <div className="border border-[var(--trace)] bg-[var(--bg-panel)] p-4 space-y-3">
          <div className="font-mono-tech text-[11px] font-bold">
            IMPORT_LEGACY // 扫描已有 .minecraft 目录（兼容 HMCL / PCL / 官方启动器）
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={dotMcPath}
              onChange={(e) => setDotMcPath(e.target.value)}
              placeholder="输入 .minecraft 目录路径，例如 E:\Game Tools\HMCL\.minecraft"
              className="flex-1 min-w-[260px] h-9 px-3 text-xs font-mono-tech bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--trace)]"
            />
            <button
              disabled={scanningDotMc}
              onClick={async () => {
                if (!dotMcPath.trim()) return;
                setScanningDotMc(true);
                try {
                  const found = await invokeScanDotMinecraft(dotMcPath.trim());
                  if (found.length === 0) {
                    onNotify("该目录下未发现任何已安装版本");
                  } else {
                    onImportDotMc(found);
                    setShowImportPanel(false);
                  }
                } catch (err) {
                  onNotify(String(err));
                } finally {
                  setScanningDotMc(false);
                }
              }}
              className="h-9 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold cursor-pointer"
            >
              {scanningDotMc ? "扫描中..." : "扫描并导入全部版本"}
            </button>
          </div>
        </div>
      )}

      {/* Axolotl-inspired Industrial Create Instance Panel */}
      {showCreatePanel && (
        <CreateInstancePanel
          mirror={mirror}
          onClose={() => setShowCreatePanel(false)}
          onCreate={(payload) => {
            onCreateInstance(payload);
            setShowCreatePanel(false);
          }}
        />
      )}

      {instances.length === 0 ? (
        <div className="border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] p-14 text-center space-y-3">
          <div className="font-mono-tech text-xs text-[var(--text-muted)]">
            INSTANCE BAY EMPTY // 当前实例库为空
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            点击右上角「新建实例」下载全新 Minecraft 版本，或「导入 .minecraft」一键接管已有目录。
          </p>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {instances.map((inst, idx) => (
            <div
              key={inst.id}
              onClick={() => onOpenDetail(inst.id)}
              className="group border border-[var(--border-hairline)] hover:border-[var(--trace)] bg-[var(--bg-panel)] transition-colors cursor-pointer flex flex-col"
            >
              <div
                className="h-32 p-4 relative flex flex-col justify-between overflow-hidden"
                style={{ backgroundImage: inst.bannerGradient }}
              >
                <div className="absolute inset-0 bg-black/45 pointer-events-none" />
                <div className="relative z-10 flex items-center justify-between">
                  <span className="px-1.5 py-0.5 bg-black/65 border border-white/15 font-mono-tech text-[10px] text-zinc-100">
                    U-0{idx + 1} // {inst.mcVersion} {inst.loader.toUpperCase()}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAndLaunch(inst.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 transition-opacity h-7 px-2.5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    启动
                  </button>
                </div>
                <div className="relative z-10 flex items-center gap-3">
                  <InstanceEmblem
                    iconDataUrl={inst.iconDataUrl}
                    presetIcon={inst.presetIcon}
                    loader={inst.loader}
                    size={42}
                  />
                  <div className="text-base font-extrabold text-white truncate">
                    {inst.name}
                  </div>
                </div>
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                  {inst.description}
                </p>
                <div className="flex items-center justify-between text-[11px] font-mono-tech text-[var(--text-muted)] pt-2.5 border-t border-[var(--border-hairline)]">
                  <span>{inst.modCount} MODS · {inst.memoryMb / 1024}G</span>
                  <span>{inst.playTimeHours}H</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] divide-y divide-[var(--border-hairline)]">
          {instances.map((inst, idx) => (
            <div
              key={inst.id}
              onClick={() => onOpenDetail(inst.id)}
              className="p-3.5 hover:bg-[var(--bg-hover)] flex items-center justify-between gap-4 cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <InstanceEmblem
                  iconDataUrl={inst.iconDataUrl}
                  presetIcon={inst.presetIcon}
                  loader={inst.loader}
                  size={36}
                />
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate">
                    <span className="font-mono-tech text-[11px] text-[var(--text-muted)] mr-2">
                      U-0{idx + 1}
                    </span>
                    {inst.name}
                  </div>
                  <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
                    MC {inst.mcVersion} · {inst.loader.toUpperCase()} · {inst.modCount} MODS · {inst.javaVersion}
                  </div>
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectAndLaunch(inst.id);
                }}
                className="h-8 px-3.5 border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                启动
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
