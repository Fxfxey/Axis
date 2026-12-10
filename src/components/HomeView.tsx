import {
  ArrowUpRight,
  Clock,
  Cpu,
  FolderOpen,
  Package,
  Plus,
  Sliders,
  UserPlus,
} from "lucide-react";
import { AccountItem, InstanceItem, ScreenshotItem } from "@/data/mockData";
import { SkinViewer3D } from "@/components/SkinViewer3D";
import {
  defaultIconForLoader,
  InstanceEmblem,
  McPixelIcon,
} from "@/components/McIcons";
import { invokeOpenLocalFolder, resolveLocalAssetUrl } from "@/services/launcherApi";
import { cn } from "@/lib/utils";

interface HomeViewProps {
  instances: InstanceItem[];
  selectedInstance: InstanceItem | null;
  activeAccount: AccountItem | null;
  onSelectInstance: (id: string) => void;
  onOpenInstanceDetail: (id: string) => void;
  onOpenInstancesPage: () => void;
  onOpenAccounts: () => void;
  onOpenScreenshots: () => void;
  onOpenDiscover: () => void;
  onNotify: (msg: string) => void;
  screenshots: ScreenshotItem[];
}

export function HomeView({
  instances,
  selectedInstance,
  activeAccount,
  onSelectInstance,
  onOpenInstanceDetail,
  onOpenInstancesPage,
  onOpenAccounts,
  onOpenScreenshots,
  onOpenDiscover,
  onNotify,
  screenshots,
}: HomeViewProps) {
  const selectedIndex = selectedInstance
    ? Math.max(
        0,
        instances.findIndex((i) => i.id === selectedInstance.id)
      )
    : 0;
  const updatableCount = selectedInstance
    ? selectedInstance.mods.filter((m) => m.hasUpdate).length
    : 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 pb-6">
      {/* LEFT MAIN COLUMN (7/12) */}
      <div className="xl:col-span-7 flex flex-col gap-4">
        {selectedInstance ? (
          <section className="relative border border-[var(--border-strong)] bg-[var(--bg-panel)] overflow-hidden flex flex-col justify-between min-h-[380px]">
            <div
              className="absolute inset-0 opacity-90 pointer-events-none"
              style={{ backgroundImage: selectedInstance.bannerGradient }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090a0c] via-[#090a0c]/55 to-[#090a0c]/25 pointer-events-none" />

            <div className="absolute top-3 left-3 w-3 h-3 border-t-2 border-l-2 border-[var(--signal)] pointer-events-none" />
            <div className="absolute top-3 right-3 w-3 h-3 border-t-2 border-r-2 border-white/30 pointer-events-none" />

            {/* Subtle Oversized Pixel Emblem Watermark to enrich visual composition */}
            <div className="absolute right-8 top-12 opacity-[0.14] pointer-events-none select-none">
              <McPixelIcon
                iconId={
                  selectedInstance.presetIcon ??
                  defaultIconForLoader(selectedInstance.loader)
                }
                size={156}
              />
            </div>

            <div className="relative z-10 p-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 bg-[var(--signal)] text-[var(--signal-ink)] font-mono-tech text-[11px] font-extrabold tracking-wider">
                  UNIT-0{selectedIndex + 1}
                </span>
                <span className="px-2 py-0.5 bg-[#161616]/90 border border-white/15 text-zinc-100 text-[11px] font-medium">
                  {selectedInstance.tag}
                </span>
                <span className="px-2 py-0.5 bg-[#161616]/90 border border-white/15 text-zinc-300 font-mono-tech text-[11px]">
                  {selectedInstance.mcVersion} // {selectedInstance.loader.toUpperCase()}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    const path =
                      selectedInstance.externalDirPath ||
                      `.lumina/instances/${selectedInstance.id}`;
                    const opened = await invokeOpenLocalFolder(path);
                    if (!opened) onNotify(`实例目录：${path}（原生桌面窗口可直接打开）`);
                  }}
                  className="h-8 px-2.5 bg-black/50 hover:bg-black/75 border border-white/15 text-zinc-200 text-xs flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="打开目录"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => onOpenInstanceDetail(selectedInstance.id)}
                  className="h-8 px-3 bg-black/50 hover:bg-white hover:text-black border border-white/20 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  配置与模组
                </button>
              </div>
            </div>

            <div className="relative z-10 p-6 pt-12 space-y-5">
              <div className="flex items-start gap-4">
                <InstanceEmblem
                  iconDataUrl={selectedInstance.iconDataUrl}
                  presetIcon={selectedInstance.presetIcon}
                  loader={selectedInstance.loader}
                  size={68}
                />
                <div className="space-y-1.5 min-w-0">
                  <div className="font-mono-tech text-[10px] tracking-[0.22em] text-zinc-400 uppercase">
                    ACTIVE DEPLOYMENT PROFILE // 已锁定实例
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight truncate">
                    {selectedInstance.name}
                  </h1>
                  <p className="text-xs sm:text-sm text-zinc-300 max-w-xl leading-relaxed">
                    {selectedInstance.description}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 border border-white/15 bg-[#121316]/92 divide-x divide-white/15">
                <div className="p-3">
                  <div className="text-[10px] font-mono-tech text-zinc-400 flex items-center gap-1">
                    <Package className="w-3 h-3" /> MOD 装载
                  </div>
                  <div className="text-sm font-mono-tech font-bold text-white mt-1">
                    {selectedInstance.modCount} 个
                    {updatableCount > 0 && (
                      <span className="ml-1.5 text-[10px] text-[#d9ff00]">
                        +{updatableCount} 更新
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] font-mono-tech text-zinc-400 flex items-center gap-1">
                    <Cpu className="w-3 h-3" /> 内存分配
                  </div>
                  <div className="text-sm font-mono-tech font-bold text-white mt-1 truncate">
                    {selectedInstance.memoryMb / 1024} GB
                  </div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] font-mono-tech text-zinc-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> 状态
                  </div>
                  <div className="text-sm font-mono-tech font-bold text-white mt-1">
                    {selectedInstance.lastPlayed}
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section className="border border-[var(--border-strong)] bg-[var(--bg-panel)] p-8 min-h-[380px] flex flex-col justify-between">
            <div className="font-mono-tech text-[10px] tracking-[0.22em] text-[var(--text-muted)]">
              NO ACTIVE UNIT // 尚未创建游戏实例
            </div>
            <div className="space-y-3 max-w-lg">
              <h1 className="text-3xl font-extrabold tracking-tight">
                欢迎使用 Axis
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                当前实例库为空。你可以立即创建一个全新的隔离 Minecraft 实例（自动拉取 929+ 全量官方/镜像版本），或直接扫描导入本机已有的 `.minecraft` 目录。
              </p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={onOpenInstancesPage}
                className="h-10 px-5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                新建或导入实例
              </button>
              <button
                onClick={onOpenDiscover}
                className="h-10 px-4 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                浏览 Modrinth 资源 <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </section>
        )}

        {/* Bottom Left: Recent Captures & Resource Hub Shortcut */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div className="md:col-span-3 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-[var(--signal)]" />
                本地影像档案
              </div>
              <button
                onClick={onOpenScreenshots}
                className="text-[11px] font-mono-tech text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-0.5 cursor-pointer"
              >
                全部 <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>

            {screenshots.length === 0 ? (
              <div className="py-6 text-center text-[11px] font-mono-tech text-[var(--text-muted)] border border-[var(--border-hairline)] ef-hatch">
                暂无本地截图（游戏内按 F2 截图后自动同步）
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {screenshots.slice(0, 2).map((shot) => {
                  const imgSrc = resolveLocalAssetUrl(shot.path);
                  return (
                    <div
                      key={shot.id}
                      onClick={onOpenScreenshots}
                      className="group relative aspect-video border border-[var(--border-hairline)] hover:border-[var(--trace)] overflow-hidden cursor-pointer bg-[var(--bg-canvas)] flex flex-col justify-end"
                    >
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={shot.title}
                          loading="lazy"
                          className="absolute inset-0 w-full h-full object-cover"
                        />
                      )}
                      <div className="relative z-10 p-2 bg-gradient-to-t from-black/85 to-transparent">
                        <div className="text-[11px] font-semibold text-white truncate">
                          {shot.title}
                        </div>
                        <div className="text-[9px] font-mono-tech text-zinc-300 truncate">
                          {shot.instanceName}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="md:col-span-2 border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono-tech text-[var(--text-muted)] tracking-wider">
                REPO // MODRINTH LIVE API
              </div>
              <div className="text-sm font-bold">在线资源中心</div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                直连 Modrinth 实时检索模组、光影与整合包，并查看版本依赖。
              </p>
            </div>
            <button
              onClick={onOpenDiscover}
              className="h-9 w-full border border-[var(--border-strong)] hover:bg-[var(--signal)] hover:text-[var(--signal-ink)] hover:border-transparent text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              进入资源中心 <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN (5/12): Holographic 3D Skin Stage + Cartridge Switcher */}
      <div className="xl:col-span-5 flex flex-col gap-4">
        <section className="border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-4 flex items-center justify-between gap-4 relative overflow-hidden">
          {activeAccount ? (
            <>
              <div className="space-y-2.5 z-10">
                <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
                  OPERATOR // 当前角色
                </div>
                <div>
                  <div className="text-lg font-extrabold tracking-tight">
                    {activeAccount.username}
                  </div>
                  <div className="text-[11px] font-mono-tech text-[var(--text-secondary)] mt-0.5">
                    {activeAccount.type === "microsoft"
                      ? "微软正版"
                      : activeAccount.type === "authlib"
                      ? `外置登录 · ${activeAccount.serverName}`
                      : "离线本地档案"}
                  </div>
                </div>
                <div>
                  <button
                    onClick={onOpenAccounts}
                    className="mt-1 h-8 px-3 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer"
                  >
                    管理账号 / 皮肤
                  </button>
                </div>
              </div>

              <div
                onClick={onOpenAccounts}
                className="w-36 h-42 shrink-0 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-canvas)] relative cursor-pointer group overflow-hidden"
                title="点击进入 3D 皮肤工作室"
              >
                <SkinViewer3D
                  width={140}
                  height={164}
                  skinDataUrl={activeAccount.skinDataUrl}
                  capeId={activeAccount.capeId}
                  model={activeAccount.skinModel ?? "default"}
                  animate
                  autoRotate={false}
                  interactive={false}
                />
              </div>
            </>
          ) : (
            <div className="w-full py-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                  NO ACCOUNT // 未登录账号
                </div>
                <div className="text-sm font-bold mt-1">添加你的第一个游戏账号</div>
                <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                  支持微软正版、外置皮肤站与离线模式
                </div>
              </div>
              <button
                onClick={onOpenAccounts}
                className="h-9 px-4 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                去添加
              </button>
            </div>
          )}
        </section>

        {/* Instance Cartridge Switcher Stack */}
        <section className="flex-1 border border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
            <div className="text-xs font-bold flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-[var(--signal)]" />
              快速切换实例卡槽
            </div>
            <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
              {instances.length} UNITS
            </span>
          </div>

          {instances.length === 0 ? (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center gap-2 text-xs font-mono-tech text-[var(--text-muted)]">
              <span>EMPTY BAY // 暂无实例</span>
              <button
                onClick={onOpenInstancesPage}
                className="mt-1 h-8 px-3 border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] font-sans text-xs cursor-pointer"
              >
                前往实例库创建
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] flex-1">
              {instances.map((inst, idx) => {
                const active = selectedInstance?.id === inst.id;
                return (
                  <button
                    key={inst.id}
                    onClick={() => onSelectInstance(inst.id)}
                    className={cn(
                      "w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer relative",
                      active ? "bg-[var(--signal-soft)]" : "hover:bg-[var(--bg-hover)]"
                    )}
                  >
                    {active && (
                      <span className="absolute left-0 inset-y-0 w-[3px] bg-[var(--signal)]" />
                    )}
                    <div className="flex items-center gap-3 min-w-0">
                      <InstanceEmblem
                        iconDataUrl={inst.iconDataUrl}
                        presetIcon={inst.presetIcon}
                        loader={inst.loader}
                        size={34}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate text-[var(--text-primary)]">
                          <span className="font-mono-tech text-[10px] text-[var(--text-muted)] mr-1.5">
                            0{idx + 1}
                          </span>
                          {inst.name}
                        </div>
                        <div className="text-[10px] font-mono-tech text-[var(--text-muted)] mt-0.5">
                          {inst.mcVersion} · {inst.loader} · {inst.modCount} MODS
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-mono-tech text-[var(--text-muted)] shrink-0">
                      {active ? "LOCKED" : inst.lastPlayed}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
