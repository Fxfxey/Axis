import {
  CheckCircle2,
  ChevronUp,
  Cpu,
  Download,
  Play,
  Square,
  Wifi,
  X,
} from "lucide-react";
import { DownloadTask, InstanceItem } from "@/data/mockData";
import { cn } from "@/lib/utils";

interface CommandDockProps {
  selectedInstance: InstanceItem | null;
  instanceIndex: number;
  mirror: string;
  launchState: {
    status: "idle" | "preparing" | "running";
    stageText: string;
    progress: number;
  };
  onLaunchOrStop: () => void;
  downloads: DownloadTask[];
  drawerOpen: boolean;
  onToggleDrawer: () => void;
  onClearCompleted: () => void;
  onOpenInstanceDetail: () => void;
}

export function CommandDock({
  selectedInstance,
  instanceIndex,
  mirror,
  launchState,
  onLaunchOrStop,
  downloads,
  drawerOpen,
  onToggleDrawer,
  onClearCompleted,
  onOpenInstanceDetail,
}: CommandDockProps) {
  const activeTasks = downloads.filter((t) => t.status !== "completed");
  const primaryTask = activeTasks[0];

  return (
    <>
      {/* Upward Expandable Industrial Download Telemetry Drawer */}
      {drawerOpen && (
        <div className="fixed bottom-16 right-4 z-40 w-[400px] max-w-[calc(100vw-2rem)] glass-industrial shadow-2xl">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between bg-[var(--bg-panel-alt)]">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="w-2 h-2 bg-[var(--signal)]" />
              <span>传输队列</span>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                // {downloads.length} TASKS
              </span>
            </div>
            <div className="flex items-center gap-2">
              {downloads.some((t) => t.status === "completed") && (
                <button
                  onClick={onClearCompleted}
                  className="text-[11px] font-mono-tech text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  [清理已完成]
                </button>
              )}
              <button
                onClick={onToggleDrawer}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto lumina-scroll divide-y divide-[var(--border-hairline)]">
            {downloads.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono-tech text-[var(--text-muted)]">
                QUEUE EMPTY // 暂无下载任务
              </div>
            ) : (
              downloads.map((task) => (
                <div key={task.id} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{task.title}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {task.subtitle}
                      </div>
                    </div>
                    {task.status === "completed" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <span className="font-mono-tech text-xs font-bold text-[var(--text-primary)] shrink-0">
                        {task.progress}%
                      </span>
                    )}
                  </div>

                  <div className="h-1.5 w-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--signal)] transition-all duration-300"
                      style={{ width: `${task.progress}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-muted)]">
                    <span>NODE: {task.mirror}</span>
                    <span>{task.status === "completed" ? "SHA1 OK" : task.speed}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Persistent Bottom Tactical Command Bar */}
      <footer className="h-15 shrink-0 border-t border-[var(--border-strong)] bg-[var(--bg-panel)] flex items-stretch justify-between select-none z-30">
        {/* Left: Locked Active Instance Readout */}
        <button
          onClick={onOpenInstanceDetail}
          disabled={!selectedInstance}
          className="flex items-center gap-3 px-4 border-r border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-60 disabled:cursor-default transition-colors cursor-pointer min-w-0 max-w-[340px]"
          title={selectedInstance ? "点击进入当前实例详情" : "请先新建或导入实例"}
        >
          <div className="px-1.5 py-1 bg-[var(--bg-canvas)] border border-[var(--border-strong)] font-mono-tech text-[10px] font-bold shrink-0">
            {selectedInstance ? `U-0${instanceIndex + 1}` : "--"}
          </div>
          <div className="min-w-0 text-left">
            <div className="text-xs font-bold truncate text-[var(--text-primary)]">
              {selectedInstance ? selectedInstance.name : "未选择实例"}
            </div>
            <div className="text-[10px] font-mono-tech text-[var(--text-muted)] truncate">
              {selectedInstance
                ? `MC ${selectedInstance.mcVersion} · ${selectedInstance.loader.toUpperCase()} · ${selectedInstance.modCount} MODS`
                : "前往「02 实例库」新建或导入 .minecraft"}
            </div>
          </div>
        </button>

        {/* Center: Live Hardware & Mirror Telemetry + Download Trigger */}
        <div className="flex-1 flex items-center justify-between px-4 gap-4 min-w-0">
          <div className="hidden md:flex items-center gap-5 text-[11px] font-mono-tech text-[var(--text-secondary)]">
            {selectedInstance && (
              <span className="flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                {selectedInstance.memoryMb / 1024}G RAM
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              MIRROR: {mirror}
            </span>
          </div>

          {/* Inline Download Status Capsule */}
          <button
            onClick={onToggleDrawer}
            className={cn(
              "ml-auto h-9 px-3 border flex items-center gap-2.5 text-xs transition-colors cursor-pointer min-w-[180px] max-w-[280px]",
              drawerOpen
                ? "border-[var(--signal)] bg-[var(--signal-soft)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
            )}
          >
            <Download
              className={cn(
                "w-3.5 h-3.5 shrink-0",
                primaryTask ? "text-[var(--text-primary)] animate-bounce" : "text-[var(--text-muted)]"
              )}
            />
            <div className="min-w-0 flex-1 text-left">
              {primaryTask ? (
                <>
                  <div className="text-[10px] font-mono-tech truncate">
                    {primaryTask.progress}% · {primaryTask.speed}
                  </div>
                  <div className="h-1 w-full bg-[var(--bg-panel-alt)] mt-1 overflow-hidden">
                    <div
                      className="h-full bg-[var(--signal)] transition-all duration-300"
                      style={{ width: `${primaryTask.progress}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="text-[11px] font-mono-tech text-[var(--text-muted)]">
                  下载队列 ({downloads.length})
                </div>
              )}
            </div>
            <ChevronUp
              className={cn(
                "w-3.5 h-3.5 text-[var(--text-muted)] transition-transform shrink-0",
                drawerOpen && "rotate-180"
              )}
            />
          </button>
        </div>

        {/* Right: Iconic Chamfered Signal-Yellow Launch Trigger */}
        <div className="p-2 pl-0 flex items-center shrink-0">
          <button
            onClick={onLaunchOrStop}
            disabled={!selectedInstance}
            className={cn(
              "relative overflow-hidden h-full px-7 chamfer-sm font-bold text-xs tracking-wider flex items-center gap-2.5 transition-all active:scale-[0.98]",
              !selectedInstance
                ? "bg-[var(--bg-panel-alt)] text-[var(--text-muted)] cursor-not-allowed"
                : launchState.status === "running"
                ? "bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                : "bg-[var(--signal)] hover:brightness-95 text-[var(--signal-ink)] cursor-pointer"
            )}
          >
            {launchState.status === "preparing" && (
              <div
                className="absolute inset-y-0 left-0 bg-black/15 hazard-stripe transition-all duration-300"
                style={{ width: `${launchState.progress}%` }}
              />
            )}
            <span className="relative z-10 flex items-center gap-2">
              {launchState.status === "running" ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>终止运行</span>
                  <span className="font-mono-tech text-[10px] opacity-80">ABORT</span>
                </>
              ) : launchState.status === "preparing" ? (
                <>
                  <span className="font-mono-tech">{launchState.progress}%</span>
                  <span>{launchState.stageText}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>立即启动</span>
                  <span className="font-mono-tech text-[10px] opacity-70">DEPLOY</span>
                </>
              )}
            </span>
          </button>
        </div>
      </footer>
    </>
  );
}

export function ToastBanner({
  message,
  onClose,
}: {
  message: string | null;
  onClose: () => void;
}) {
  if (!message) return null;
  return (
    <div className="fixed top-15 right-5 z-50 px-3.5 py-2 glass-industrial border-l-2 border-l-[var(--signal)] shadow-2xl flex items-center gap-3 text-xs">
      <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">SYS</span>
      <span className="font-medium">{message}</span>
      <button
        onClick={onClose}
        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
