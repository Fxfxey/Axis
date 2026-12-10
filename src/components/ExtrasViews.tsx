import { useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Gauge,
  Globe,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  AccountItem,
  InstanceItem,
  JavaRuntime,
  LogEntry,
  ScreenshotItem,
} from "@/data/mockData";
import { SkinViewer3D } from "@/components/SkinViewer3D";
import { analyzeCrashLog } from "@/services/crashAnalyzer";
import {
  benchmarkMirrors,
  invokeOpenLocalFolder,
  resolveLocalAssetUrl,
} from "@/services/launcherApi";
import {
  GAME_LANGUAGE_CHOICES,
  GameLanguageOption,
  ThemeMode,
  UI_TEXT,
  UiLanguage,
} from "@/lib/i18n";
import { cn } from "@/lib/utils";

/* ==================== 1. Screenshots Archive ==================== */
export function ScreenshotsView({
  screenshots,
  instances,
  onRefreshScreenshots,
  onNotify,
}: {
  screenshots: ScreenshotItem[];
  instances: InstanceItem[];
  onRefreshScreenshots?: () => void;
  onNotify: (msg: string) => void;
}) {
  const [filterInst, setFilterInst] = useState("all");
  const [preview, setPreview] = useState<ScreenshotItem | null>(null);

  const list =
    filterInst === "all"
      ? screenshots
      : screenshots.filter((s) => s.instanceId === filterInst);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
            04 // VISUAL CAPTURE ARCHIVE
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">影像档案</h1>
        </div>

        <div className="flex items-center gap-2">
          {onRefreshScreenshots && (
            <button
              onClick={onRefreshScreenshots}
              className="h-8.5 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重新扫描
            </button>
          )}
          <select
            value={filterInst}
            onChange={(e) => setFilterInst(e.target.value)}
            className="h-8.5 px-3 text-xs bg-[var(--bg-panel)] border border-[var(--border-hairline)]"
          >
            <option value="all">全部实例 ({screenshots.length})</option>
            {instances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="p-12 text-center border border-[var(--border-hairline)] bg-[var(--bg-panel)] font-mono-tech text-xs text-[var(--text-muted)]">
          NO CAPTURES // 暂无本地截图（在游戏内按 F2 截图后点击「重新扫描」即可查看高清原图）
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((shot, idx) => {
            const imgSrc = resolveLocalAssetUrl(shot.path);
            return (
              <div
                key={shot.id}
                onClick={() => setPreview(shot)}
                className="group border border-[var(--border-hairline)] hover:border-[var(--trace)] bg-[var(--bg-panel)] transition-colors cursor-pointer overflow-hidden"
              >
                <div className="aspect-video relative bg-[var(--bg-canvas)] flex items-center justify-center overflow-hidden">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={shot.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  ) : (
                    <span className="font-mono-tech text-xs text-[var(--text-muted)] px-3 text-center truncate">
                      {shot.title}
                    </span>
                  )}
                  <span className="absolute top-2.5 left-2.5 px-1.5 py-0.5 bg-black/70 font-mono-tech text-[10px] text-zinc-200 border border-white/15">
                    IMG_{String(idx + 1).padStart(2, "0")} · {shot.resolution}
                  </span>
                </div>
                <div className="p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold truncate">{shot.title}</div>
                    <div className="text-[11px] font-mono-tech text-[var(--text-muted)] truncate mt-0.5">
                      {shot.instanceName} {shot.takenAt ? `· ${shot.takenAt}` : ""}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {preview && (
        <div
          onClick={() => setPreview(null)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl border border-[var(--border-strong)] bg-[var(--bg-panel)]"
          >
            <div className="aspect-video relative bg-black flex items-center justify-center overflow-hidden">
              {resolveLocalAssetUrl(preview.path) ? (
                <img
                  src={resolveLocalAssetUrl(preview.path)}
                  alt={preview.title}
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <div
                  className="w-full h-full flex items-center justify-center font-mono-tech text-xs text-zinc-400"
                  style={{ backgroundImage: preview.gradient }}
                >
                  {preview.title}
                </div>
              )}
              <button
                onClick={() => setPreview(null)}
                aria-label="关闭预览"
                className="absolute top-3 right-3 w-8 h-8 bg-black/70 hover:bg-[#b3261e] text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-bold truncate">{preview.title}</div>
                <div className="text-xs font-mono-tech text-[var(--text-muted)] truncate">
                  {preview.instanceName} // {preview.shader} // {preview.resolution}
                  {preview.takenAt ? ` // ${preview.takenAt}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {preview.path && (
                  <button
                    onClick={async () => {
                      const folder = preview.path!.replace(/[\\/][^\\/]+$/, "");
                      const ok = await invokeOpenLocalFolder(folder);
                      if (!ok) onNotify(`截图路径：${preview.path}`);
                    }}
                    className="h-8.5 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer"
                  >
                    打开所在目录
                  </button>
                )}
                <button
                  onClick={() => {
                    if (preview.path && navigator.clipboard) {
                      navigator.clipboard.writeText(preview.path).catch(() => {});
                    }
                    onNotify(`已复制路径：${preview.title}`);
                  }}
                  className="h-8.5 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制路径
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== 2. Multiplayer P2P Tunnel (Planned for v0.5) ==================== */
export function MultiplayerView({ onNotify }: { onNotify: (msg: string) => void }) {
  return (
    <div className="space-y-4 pb-8">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
          05 // P2P LAN TUNNEL
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">联机隧道</h1>
      </div>

      <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-8 ef-hatch space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 border border-[var(--border-strong)] bg-[var(--bg-canvas)] flex items-center justify-center">
            <Radio className="w-5 h-5 text-[var(--text-secondary)]" />
          </div>
          <div>
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              STATUS // PLANNED (v0.5)
            </div>
            <h2 className="text-base font-bold mt-0.5">P2P 局域网联机隧道暂未启用</h2>
          </div>
        </div>
        <p className="text-xs text-[var(--text-secondary)] max-w-2xl leading-relaxed">
          联机隧道后端（自动监听游戏内局域网端口、穿透 NAT 与本地端口映射）计划在 v0.5 阶段接入。在真实穿透服务就绪前，此处不提供模拟房间号或虚拟延迟数据。
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={() => onNotify("P2P 联机隧道计划在 v0.5 阶段上线")}
            className="h-8.5 px-4 border border-[var(--border-strong)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            查看规划状态
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== 3. Accounts & 3D Skin Studio ==================== */
export function AccountsView({
  accounts,
  activeAccountId,
  onSelectAccount,
  onAddOfflineAccount,
  onUpdateAccountSkin,
  onNotify,
}: {
  accounts: AccountItem[];
  activeAccountId: string;
  onSelectAccount: (id: string) => void;
  onAddOfflineAccount: (username: string) => void;
  onUpdateAccountSkin: (
    accountId: string,
    patch: { skinDataUrl?: string; skinModel?: "default" | "slim" }
  ) => void;
  onNotify: (msg: string) => void;
}) {
  const [offlineName, setOfflineName] = useState("");
  const [skinAnim, setSkinAnim] = useState<"idle" | "walk" | "run">("walk");
  const skinFileRef = useRef<HTMLInputElement | null>(null);
  const active = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];
  const currentModel = active.skinModel ?? "default";

  const handleSkinUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onUpdateAccountSkin(active.id, { skinDataUrl: reader.result });
        onNotify(`已加载本地皮肤：${file.name}`);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4 pb-8">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
          OPERATOR // IDENTITY & WEBGL 3D SKIN STUDIO
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">账号与 3D 皮肤</h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Real Interactive WebGL 3D Skin Stage */}
        <div className="lg:col-span-2 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 flex flex-col items-center justify-between gap-4">
          <div className="w-full flex items-center justify-between text-xs">
            <span className="font-bold">{active.username}</span>
            <span className="font-mono-tech text-[10px] px-2 py-0.5 bg-[var(--signal-soft)] border border-[var(--border-hairline)]">
              {currentModel === "slim" ? "ALEX (纤细)" : "STEVE (标准)"}
            </span>
          </div>

          <div className="w-full flex items-center justify-center bg-[var(--bg-canvas)] border border-[var(--border-hairline)] relative py-2">
            <div className="absolute top-2 left-2.5 font-mono-tech text-[9px] text-[var(--text-muted)] pointer-events-none">
              DRAG TO ROTATE 360°
            </div>
            <SkinViewer3D
              width={230}
              height={270}
              skinDataUrl={active.skinDataUrl}
              skinPrimary={active.skinPrimary}
              skinSecondary={active.skinSecondary}
              skinEyes={active.skinEyes}
              model={currentModel}
              animate
              autoRotate
              interactive
              className="cursor-grab active:cursor-grabbing"
            />
          </div>

          {/* Animation & Model Controls */}
          <div className="w-full flex items-center justify-between gap-2">
            <div className="flex border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
              {(
                [
                  { id: "idle", label: "待机" },
                  { id: "walk", label: "行走" },
                  { id: "run", label: "奔跑" },
                ] as const
              ).map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSkinAnim(a.id)}
                  className={cn(
                    "h-7 px-2.5 text-[11px] cursor-pointer transition-colors",
                    skinAnim === a.id
                      ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <button
              onClick={() =>
                onUpdateAccountSkin(active.id, {
                  skinModel: currentModel === "default" ? "slim" : "default",
                })
              }
              className="h-7 px-2.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] text-[11px] font-mono-tech cursor-pointer"
            >
              切换臂型
            </button>
          </div>

          <div className="w-full flex gap-2">
            <input
              ref={skinFileRef}
              type="file"
              accept="image/png"
              onChange={handleSkinUpload}
              className="hidden"
            />
            <button
              onClick={() => skinFileRef.current?.click()}
              className="flex-1 h-9 border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-xs font-bold transition-colors cursor-pointer"
            >
              上传本地皮肤 (.png)
            </button>
            <button
              onClick={() => {
                onUpdateAccountSkin(active.id, { skinDataUrl: undefined });
                onNotify("已重置为默认皮肤纹理");
              }}
              className="h-9 px-3 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] cursor-pointer"
              title="还原默认皮肤"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Account Roster */}
        <div className="lg:col-span-3 space-y-4">
          <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] divide-y divide-[var(--border-hairline)]">
            {accounts.map((acc) => {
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
                    <div
                      className="w-8 h-8 border border-white/20"
                      style={{ backgroundColor: acc.skinPrimary }}
                    />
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
            })}
          </div>

          <div className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              ADD_CREDENTIAL // 添加认证账号
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                onClick={() => onNotify("已呼出微软 OAuth2 设备码登录（Phase 2 接入）")}
                className="h-10 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                微软正版登录
              </button>
              <button
                onClick={() => onNotify("已打开 Authlib-Injector 服务器配置（支持 LittleSkin）")}
                className="h-10 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                外置登录 (LittleSkin)
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={offlineName}
                onChange={(e) => setOfflineName(e.target.value)}
                placeholder="输入离线用户名..."
                className="flex-1 h-9 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-hairline)] focus:outline-none focus:border-[var(--trace)]"
              />
              <button
                onClick={() => {
                  if (!offlineName.trim()) return;
                  onAddOfflineAccount(offlineName.trim());
                  setOfflineName("");
                }}
                className="h-9 px-3.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                创建离线
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ==================== 4. Live Console & Crash Analyzer ==================== */
export function ConsoleView({
  logs,
  onImportLogText,
  onClearLogs,
}: {
  logs: LogEntry[];
  onImportLogText: (filename: string, text: string) => void;
  onClearLogs: () => void;
}) {
  const logFileRef = useRef<HTMLInputElement | null>(null);
  const fullText = logs.map((l) => l.message).join("\n");
  const diagnoses = analyzeCrashLog(fullText);

  const handleLogFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onImportLogText(file.name, reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f) handleLogFile(f);
      }}
      className="space-y-4 pb-8 flex flex-col h-full"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
            06 // REALTIME TELEMETRY & CRASH DIAGNOSTICS
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">实时日志与崩溃诊断</h1>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={logFileRef}
            type="file"
            accept=".log,.txt"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleLogFile(f);
            }}
            className="hidden"
          />
          <button
            onClick={() => logFileRef.current?.click()}
            className="h-8.5 px-3 border border-[var(--border-strong)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer"
          >
            导入 / 拖入 crash-report
          </button>
          <button
            onClick={onClearLogs}
            className="h-8.5 px-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:bg-[var(--bg-hover)] text-xs cursor-pointer"
          >
            清空终端
          </button>
        </div>
      </div>

      {diagnoses.length > 0 && (
        <div className="space-y-2.5">
          {diagnoses.map((d) => (
            <div
              key={d.code}
              className="border-l-4 border-l-[var(--trace)] border border-[var(--border-strong)] bg-[var(--signal-soft)] p-4 flex items-start gap-3"
            >
              <AlertTriangle className="w-5 h-5 text-[var(--trace)] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-[var(--signal)] text-[var(--signal-ink)] font-bold">
                    {d.code}
                  </span>
                  <span>{d.title}</span>
                </div>
                <div className="text-[var(--text-secondary)]">原因：{d.cause}</div>
                <div className="text-[var(--text-primary)] font-medium">建议：{d.suggestion}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-[340px] border border-[var(--border-hairline)] bg-[#07080a] p-4 font-mono-tech text-xs overflow-y-auto lumina-scroll space-y-1.5">
        {logs.map((entry) => (
          <div key={entry.id} className="leading-relaxed flex gap-2">
            <span className="text-zinc-500 shrink-0">[{entry.time}]</span>
            <span
              className={cn(
                "shrink-0 font-bold",
                entry.level === "ERROR"
                  ? "text-rose-400"
                  : entry.level === "WARN"
                  ? "text-[#d9ff00]"
                  : "text-emerald-400"
              )}
            >
              [{entry.level}]
            </span>
            <span className="text-zinc-400 shrink-0">[{entry.thread}]</span>
            <span className="text-zinc-200 break-all">{entry.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==================== 5. Global System Settings ==================== */
export function SettingsView({
  javas,
  installingJavaId,
  configDir,
  themeMode,
  onChangeThemeMode,
  uiLanguage,
  onChangeUiLanguage,
  gameLanguage,
  onChangeGameLanguage,
  onInstallJava,
  onRescanJavas,
  mirror,
  onChangeMirror,
  onNotify,
}: {
  javas: JavaRuntime[];
  installingJavaId?: string | null;
  configDir?: string | null;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  uiLanguage: UiLanguage;
  onChangeUiLanguage: (lang: UiLanguage) => void;
  gameLanguage: GameLanguageOption;
  onChangeGameLanguage: (lang: GameLanguageOption) => void;
  onInstallJava: (id: string) => void;
  onRescanJavas: () => void;
  mirror: string;
  onChangeMirror: (m: string) => void;
  onNotify: (msg: string) => void;
}) {
  const t = UI_TEXT[uiLanguage];
  const [testing, setTesting] = useState(false);
  const [latencies, setLatencies] = useState<Record<string, string>>({
    BMCLAPI: "待测速",
    Official: "待测速",
  });

  const runSpeedTest = async () => {
    setTesting(true);
    const results = await benchmarkMirrors();
    const next: Record<string, string> = {};
    for (const r of results) {
      next[r.id] = r.ok && r.latencyMs !== null ? `${r.latencyMs} ms` : "超时";
    }
    setLatencies(next);
    setTesting(false);
    const fastest = results
      .filter((r) => r.ok && r.latencyMs !== null)
      .sort((a, b) => (a.latencyMs ?? 9999) - (b.latencyMs ?? 9999))[0];
    if (fastest) {
      onNotify(`真实测速完成：${fastest.id} 最快 (${fastest.latencyMs} ms)`);
    } else {
      onNotify("节点测速未连通，请检查网络");
    }
  };

  return (
    <div className="space-y-5 pb-8 max-w-3xl">
      <div className="border-b border-[var(--border-hairline)] pb-4">
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
          07 // SYSTEM &amp; RUNTIME CONFIGURATION
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">{t.settingsTitle}</h1>
      </div>

      {/* Appearance & Launcher Language */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-5">
        <div>
          <h2 className="text-sm font-bold">{t.appearanceSection}</h2>
        </div>

        {/* Theme Mode: System / Dark / Light */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold">{t.themeLabel}</div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.themeDesc}</p>
          </div>
          <div className="flex border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
            {(
              [
                { id: "system" as const, label: t.themeSystem },
                { id: "dark" as const, label: t.themeDark },
                { id: "light" as const, label: t.themeLight },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeThemeMode(opt.id)}
                className={cn(
                  "h-8.5 px-3.5 text-xs font-medium transition-colors cursor-pointer",
                  themeMode === opt.id
                    ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Launcher UI Language */}
        <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold">{t.uiLangLabel}</div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.uiLangDesc}</p>
          </div>
          <div className="flex border border-[var(--border-strong)] bg-[var(--bg-canvas)]">
            {(
              [
                { id: "zh-CN" as const, label: "简体中文" },
                { id: "en-US" as const, label: "English" },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => onChangeUiLanguage(opt.id)}
                className={cn(
                  "h-8.5 px-3.5 text-xs font-medium transition-colors cursor-pointer",
                  uiLanguage === opt.id
                    ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Default Game Language (First Launch options.txt) */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-bold">{t.gameLangSection}</h2>
          <div className="text-xs font-semibold mt-2">{t.gameLangLabel}</div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">{t.gameLangDesc}</p>
        </div>
        <select
          value={gameLanguage}
          onChange={(e) => onChangeGameLanguage(e.target.value as GameLanguageOption)}
          aria-label={t.gameLangLabel}
          className="w-full h-9.5 px-3 text-xs bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--trace)]"
        >
          {GAME_LANGUAGE_CHOICES.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
      </section>

      {/* Mirror Speed Benchmark */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">下载镜像节点</h2>
            <p className="text-xs text-[var(--text-muted)]">
              国内网络优先走 BMCLAPI 镜像，校验失败自动回退官方源
            </p>
          </div>
          <button
            onClick={runSpeedTest}
            disabled={testing}
            className="h-8 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-mono-tech flex items-center gap-1.5 cursor-pointer"
          >
            <Gauge className={cn("w-3.5 h-3.5", testing && "animate-spin")} />
            {testing ? "PING..." : "测速"}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { id: "BMCLAPI", label: "BMCLAPI 国内加速", desc: "全量加速原版 / Fabric / Forge / NeoForge" },
            { id: "Official", label: "Mojang 官方源", desc: "直连 piston-meta.mojang.com" },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => onChangeMirror(m.id)}
              className={cn(
                "p-3.5 border text-left transition-colors cursor-pointer relative",
                mirror === m.id
                  ? "border-[var(--trace)] bg-[var(--signal-soft)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">{m.label}</span>
                <span className="font-mono-tech text-[11px] font-bold">{latencies[m.id]}</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1">{m.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Java Runtimes */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Java 运行时矩阵</h2>
            <p className="text-xs text-[var(--text-muted)]">
              按游戏版本自动匹配 Java 8 / 17 / 21，缺失环境可一键拉取
            </p>
          </div>
          <button
            onClick={onRescanJavas}
            className="h-8 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-mono-tech flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新扫描
          </button>
        </div>

        <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)]">
          {javas.map((j) => (
            <div
              key={j.id}
              className="p-3.5 bg-[var(--bg-canvas)] flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tech text-xs font-bold">{j.version}</span>
                  <span className="text-[10px] px-1.5 py-0.5 border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                    {j.recommendedFor}
                  </span>
                </div>
                <div className="text-[11px] font-mono-tech text-[var(--text-muted)] truncate mt-0.5">
                  {j.path}
                </div>
              </div>
              {j.installed ? (
                <span className="font-mono-tech text-[11px] text-emerald-400 flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" /> READY
                </span>
              ) : (
                <button
                  disabled={Boolean(installingJavaId)}
                  onClick={() => onInstallJava(j.id)}
                  className="h-8 px-3 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  {installingJavaId === j.id ? "下载解压中..." : "自动安装"}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Local Disk Config Storage */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold">本地配置落盘</h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
            {configDir
              ? `已持久化至 ${configDir}（settings.json / instances.json / accounts.json）`
              : "浏览器预览模式使用 localStorage；原生桌面端自动落盘至 .lumina/config/*.json"}
          </p>
        </div>
        <button
          onClick={async () => {
            const target = configDir || ".lumina/config";
            const ok = await invokeOpenLocalFolder(target);
            if (!ok) onNotify(`配置目录：${target}`);
          }}
          className="h-8.5 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer shrink-0"
        >
          打开配置目录
        </button>
      </section>

      {/* Font & Open-Source License Attributions */}
      <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-5 space-y-2">
        <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
          TYPOGRAPHY &amp; LICENSES // 字体与开源声明
        </div>
        <h2 className="text-sm font-bold">内嵌字体版权标注</h2>
        <div className="text-xs text-[var(--text-secondary)] space-y-1 leading-relaxed">
          <p>
            <span className="font-bold text-[var(--text-primary)]">HarmonyOS Sans（华为鸿蒙黑体）</span>
            ：Copyright © Huawei Device Co., Ltd. All rights reserved. 依据《HarmonyOS Sans 字体使用许可协议》嵌入，不得单独售卖字体文件。
          </p>
          <p>
            <span className="font-bold text-[var(--text-primary)]">Noto Sans（思源黑体 / Google Noto Fonts）</span>
            ：Copyright © Google LLC，依据 SIL Open Font License 1.1 (OFL-1.1) 许可使用。
          </p>
        </div>
      </section>
    </div>
  );
}
