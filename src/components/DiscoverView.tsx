import { useEffect, useState } from "react";
import {
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  PackageCheck,
  Search,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import {
  DiscoverResource,
  InstanceItem,
  ResourceCategory,
  ResourceSource,
} from "@/data/mockData";
import {
  fetchModrinthProjectVersions,
  LiveDiscoverResource,
  ModrinthVersionFile,
  searchModrinthResources,
} from "@/services/launcherApi";
import { cn } from "@/lib/utils";

interface DiscoverViewProps {
  instances: InstanceItem[];
  globalQuery: string;
  onInstallResource: (
    resource: DiscoverResource,
    targetInstanceId: string,
    versionFile?: ModrinthVersionFile
  ) => void;
}

const CATEGORIES: { id: "all" | ResourceCategory; label: string }[] = [
  { id: "all", label: "全部资源" },
  { id: "modpack", label: "整合包" },
  { id: "mod", label: "模组 MOD" },
  { id: "shader", label: "光影包" },
  { id: "resourcepack", label: "资源包" },
];

function formatBytes(bytes: number): string {
  if (!bytes) return "-";
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(2)} MB`;
  return `${(bytes / 1024).toFixed(0)} KB`;
}

export function DiscoverView({
  instances,
  globalQuery,
  onInstallResource,
}: DiscoverViewProps) {
  const [category, setCategory] = useState<"all" | ResourceCategory>("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | ResourceSource>("all");
  const [localQuery, setLocalQuery] = useState("");
  const [targetInstanceId, setTargetInstanceId] = useState(instances[0]?.id ?? "");

  const [items, setItems] = useState<LiveDiscoverResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [isLive, setIsLive] = useState(false);

  // Right-hand Version & Dependency Inspector
  const [inspecting, setInspecting] = useState<LiveDiscoverResource | null>(null);
  const [versions, setVersions] = useState<ModrinthVersionFile[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [onlyCompatible, setOnlyCompatible] = useState(false);

  const keyword = (localQuery || globalQuery).trim();
  const targetInstance = instances.find((i) => i.id === targetInstanceId) ?? instances[0];

  useEffect(() => {
    let cancelled = false;

    if (sourceFilter === "CurseForge") {
      setItems([]);
      setIsLive(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const timer = window.setTimeout(async () => {
      const res = await searchModrinthResources({
        query: keyword,
        category,
        limit: 16,
      });
      if (cancelled) return;
      setItems(res.items);
      setIsLive(res.isLive);
      setLoading(false);
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [keyword, category, sourceFilter]);

  const openInspector = async (item: LiveDiscoverResource) => {
    setInspecting(item);
    setVersions([]);
    if (item.source !== "Modrinth") return;
    setLoadingVersions(true);
    const list = await fetchModrinthProjectVersions(item.id);
    setVersions(list);
    setLoadingVersions(false);
  };

  const displayedVersions = onlyCompatible && targetInstance
    ? versions.filter((v) => v.gameVersions.includes(targetInstance.mcVersion))
    : versions;

  return (
    <div className="space-y-4 pb-8 relative">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex items-center gap-2 font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
            <span>03 // MODRINTH × CURSEFORGE REPOSITORY</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 px-1.5 py-0.5 border",
                isLive
                  ? "border-emerald-500/40 text-emerald-400"
                  : "border-[var(--border-hairline)] text-[var(--text-muted)]"
              )}
            >
              {isLive ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
              {isLive ? "MODRINTH LIVE" : "OFFLINE CACHE"}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">资源中心</h1>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono-tech text-[var(--text-muted)]">TARGET:</span>
          <select
            value={targetInstanceId}
            onChange={(e) => setTargetInstanceId(e.target.value)}
            className="h-8.5 px-3 text-xs bg-[var(--bg-panel)] border border-[var(--border-hairline)] text-[var(--text-primary)]"
          >
            {instances.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} ({inst.mcVersion})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Industrial Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
        <div className="flex items-center gap-1 flex-wrap">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={cn(
                "h-8 px-3 text-xs font-medium transition-colors cursor-pointer",
                category === c.id
                  ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
          <div className="flex items-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {(["all", "Modrinth", "CurseForge"] as const).map((src) => (
              <button
                key={src}
                onClick={() => setSourceFilter(src)}
                className={cn(
                  "h-7.5 px-2.5 text-[11px] font-mono-tech cursor-pointer transition-colors",
                  sourceFilter === src
                    ? "bg-[var(--bg-panel-alt)] text-[var(--text-primary)] font-bold"
                    : "text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                )}
              >
                {src === "all" ? "ALL" : src.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="实时搜索 Modrinth，如 sodium..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--signal)]"
            />
          </div>
        </div>
      </div>

      {loading && (
        <div className="p-8 border border-[var(--border-hairline)] bg-[var(--bg-panel)] flex items-center justify-center gap-2.5 font-mono-tech text-xs text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--signal)]" />
          QUERYING MODRINTH API...
        </div>
      )}

      {!loading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {items.map((item) => (
            <div
              key={`${item.source}-${item.id}`}
              onClick={() => openInspector(item)}
              className="border border-[var(--border-hairline)] hover:border-[var(--signal)] bg-[var(--bg-panel)] p-4 flex items-start gap-4 transition-colors cursor-pointer"
            >
              {item.iconUrl ? (
                <img
                  src={item.iconUrl}
                  alt={item.name}
                  loading="lazy"
                  className="w-12 h-12 shrink-0 object-cover border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                />
              ) : (
                <div
                  className={cn(
                    "w-12 h-12 shrink-0 chamfer-sm bg-gradient-to-br flex items-center justify-center font-mono-tech text-xs font-extrabold text-white",
                    item.iconBg
                  )}
                >
                  {item.iconText}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-sm font-bold truncate">{item.name}</h3>
                    <span className="font-mono-tech text-[10px] px-1.5 py-0.5 border border-[var(--border-hairline)] text-[var(--text-secondary)] shrink-0">
                      {item.source.toUpperCase()}
                    </span>
                  </div>
                  <span className="font-mono-tech text-[11px] text-[var(--text-muted)] shrink-0">
                    ↓ {item.downloads}
                  </span>
                </div>

                <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                  {item.summary}
                </p>

                <div className="flex items-center justify-between pt-2 gap-2 border-t border-[var(--border-hairline)]">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {item.loaders.slice(0, 3).map((loader) => (
                      <span
                        key={loader}
                        className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--bg-canvas)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
                      >
                        {loader}
                      </span>
                    ))}
                    <span className="text-[10px] font-mono-tech text-[var(--text-muted)]">
                      · {item.author} · {item.updatedAt}
                    </span>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (item.source === "Modrinth") {
                        openInspector(item);
                      } else {
                        onInstallResource(item, targetInstanceId);
                      }
                    }}
                    className="h-8 px-3 chamfer-sm border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    {item.source === "Modrinth" ? (
                      <>
                        <span>版本与装载</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>一键装载</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Right-Hand Slide-Over Version & Dependency Inspector */}
      {inspecting && (
        <div
          onClick={() => setInspecting(null)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full bg-[var(--bg-panel)] border-l border-[var(--signal)] flex flex-col shadow-2xl"
          >
            <div className="p-4 border-b border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {inspecting.iconUrl ? (
                  <img
                    src={inspecting.iconUrl}
                    alt={inspecting.name}
                    className="w-11 h-11 border border-[var(--border-hairline)] object-cover shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center font-mono-tech text-xs font-bold shrink-0">
                    {inspecting.iconText}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-sm font-extrabold truncate">{inspecting.name}</div>
                  <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
                    {inspecting.source.toUpperCase()} · by {inspecting.author} · ↓ {inspecting.downloads}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setInspecting(null)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[var(--border-hairline)] space-y-2.5">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {inspecting.summary}
              </p>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-mono-tech text-[var(--text-muted)]">
                  目标实例：{targetInstance?.name} ({targetInstance?.mcVersion})
                </span>
                <label className="flex items-center gap-1.5 cursor-pointer text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={onlyCompatible}
                    onChange={(e) => setOnlyCompatible(e.target.checked)}
                  />
                  仅显示 {targetInstance?.mcVersion}
                </label>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto lumina-scroll divide-y divide-[var(--border-hairline)]">
              {loadingVersions ? (
                <div className="p-10 flex items-center justify-center gap-2 font-mono-tech text-xs text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--signal)]" />
                  FETCHING REAL VERSIONS...
                </div>
              ) : displayedVersions.length === 0 ? (
                <div className="p-10 text-center font-mono-tech text-xs text-[var(--text-muted)]">
                  暂无匹配版本（可取消勾选版本筛选查看全部）
                </div>
              ) : (
                displayedVersions.map((ver) => {
                  const reqDeps = ver.dependencies.filter(
                    (d) => d.dependencyType === "required"
                  ).length;
                  return (
                    <div key={ver.id} className="p-3.5 hover:bg-[var(--bg-hover)] space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono-tech text-xs font-bold">
                              {ver.versionNumber}
                            </span>
                            <span
                              className={cn(
                                "font-mono-tech text-[9px] px-1.5 py-0.5 uppercase border",
                                ver.versionType === "release"
                                  ? "border-emerald-500/40 text-emerald-400"
                                  : "border-amber-500/40 text-amber-300"
                              )}
                            >
                              {ver.versionType}
                            </span>
                            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                              {formatBytes(ver.sizeBytes)}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-tech text-[var(--text-muted)] truncate mt-0.5">
                            {ver.filename}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {ver.downloadUrl && (
                            <a
                              href={ver.downloadUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="浏览器直接下载 .jar"
                              className="h-7.5 w-7.5 border border-[var(--border-hairline)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            onClick={() => {
                              onInstallResource(inspecting, targetInstanceId, ver);
                              setInspecting(null);
                            }}
                            className="h-7.5 px-3 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            装载
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {ver.loaders.map((l) => (
                          <span
                            key={l}
                            className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-secondary)] uppercase"
                          >
                            {l}
                          </span>
                        ))}
                        {ver.gameVersions.slice(0, 4).map((gv) => (
                          <span
                            key={gv}
                            className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--bg-canvas)] text-[var(--text-muted)]"
                          >
                            {gv}
                          </span>
                        ))}
                        {reqDeps > 0 && (
                          <span className="font-mono-tech text-[9px] px-1.5 py-0.5 bg-[var(--signal-soft)] text-[var(--text-primary)]">
                            含 {reqDeps} 个必选前置
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
