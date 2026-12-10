import { memo } from "react";
import {
  CheckCircle2,
  ChevronUp,
  Cpu,
  Download,
  Loader2,
  Play,
  Square,
  Wifi,
  X,
} from "lucide-react";
import { DownloadTask, InstanceItem } from "@/data/mockData";
import { InstanceEmblem } from "@/components/McIcons";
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

export const CommandDock = memo(function CommandDock({
  selectedInstance,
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
  const completedTasks = downloads.filter((t) => t.status === "completed");
  const sortedTasks = [...activeTasks, ...completedTasks];
  const primaryTask = activeTasks[0];

  return (
    <>
      {/* Upward Expandable Industrial Download Telemetry Drawer */}
      {drawerOpen && (
        <div className="fixed bottom-16 right-4 z-40 w-[420px] max-w-[calc(100vw-2rem)] bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-xl">
          <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] flex items-center justify-between bg-[var(--bg-panel-alt)]">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {activeTasks.length > 0 ? (
                <Loader2 className="w-3.5 h-3.5 text-[var(--trace)] animate-spin" />
              ) : (
                <span className="w-2 h-2 bg-emerald-400" />
              )}
              <span>传输队列</span>
              <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                {activeTasks.length > 0
                  ? `// 下载中 ${activeTasks.length} 项`
                  : `// ${downloads.length} TASKS`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {completedTasks.length > 0 && (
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

          <div className="max-h-80 overflow-y-auto lumina-scroll divide-y divide-[var(--border-hairline)]">
            {sortedTasks.length === 0 ? (
              <div className="py-10 text-center text-xs font-mono-tech text-[var(--text-muted)]">
                QUEUE EMPTY // 暂无下载任务
              </div>
            ) : (
              sortedTasks.map((task) => {
                const isDone = task.status === "completed";
                return (
                  <div
                    key={task.id}
                    className={cn(
                      "p-3.5 space-y-2",
                      !isDone && "bg-[var(--signal-soft)]/35"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2">
                        {isDone ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <Loader2 className="w-4 h-4 text-[var(--trace)] animate-spin shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{task.title}</div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {task.subtitle}
                          </div>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "font-mono-tech text-xs font-bold shrink-0",
                          isDone ? "text-emerald-400" : "text-[var(--trace)]"
                        )}
                      >
                        {isDone ? "完成" : `${task.progress}%`}
                      </span>
                    </div>

                    <div className="h-2 w-full bg-[var(--bg-canvas)] border border-[var(--border-hairline)] overflow-hidden">
                      <div
                        className={cn(
                          "h-full transition-[width] duration-150",
                          isDone ? "bg-emerald-500" : "progress-stripe-active"
                        )}
                        style={{ width: `${Math.max(isDone ? 100 : 2, task.progress)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-muted)]">
                      <span>NODE: {task.mirror}</span>
                      <span>
                        {isDone
                          ? "SHA1 OK"
                          : task.speed && task.speed !== "0.0 MB/s"
                          ? `下载中 · ${task.speed}`
                          : "正在处理..."}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Persistent Bottom Tactical Command Bar (Follows Light / Dark Theme) */}
      <footer className="h-15 shrink-0 border-t border-[var(--border-hairline)] ef-cmd-bar flex items-stretch justify-between select-none z-30">
        {/* Left: Locked Active Instance Readout */}
        <button
          onClick={onOpenInstanceDetail}
          disabled={!selectedInstance}
          className="flex items-center gap-3 px-4 border-r border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] disabled:opacity-60 disabled:cursor-default transition-colors cursor-pointer min-w-0 max-w-[340px]"
          title={selectedInstance ? "点击进入当前实例详情" : "请先新建或导入实例"}
        >
          {selectedInstance ? (
            <InstanceEmblem
              iconDataUrl={selectedInstance.iconDataUrl}
              presetIcon={selectedInstance.presetIcon}
              loader={selectedInstance.loader}
              size={32}
            />
          ) : (
            <div className="w-8 h-8 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] flex items-center justify-center font-mono-tech text-[10px] text-[var(--text-muted)] shrink-0">
              --
            </div>
          )}
          <div className="min-w-0 text-left">
            <div className="text-xs font-bold truncate text-[var(--text-primary)]">
              {selectedInstance ? selectedInstance.name : "未选择实例"}
            </div>
            <div className="text-[10px] font-mono-tech text-[var(--text-muted)] truncate">
              {selectedInstance
                ? `${selectedInstance.mcVersion} │ ${selectedInstance.loader} │ ${selectedInstance.modCount} 个模组`
                : "前往「实例库」新建或导入 .minecraft"}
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
              <Wifi className="w-3.5 h-3.5 text-emerald-500" />
              MIRROR: {mirror}
            </span>
          </div>

          {/* Inline Download Status Capsule */}
          <button
            onClick={onToggleDrawer}
            className={cn(
              "ml-auto h-9 px-3 border flex items-center gap-2.5 text-xs transition-colors cursor-pointer min-w-[200px] max-w-[300px]",
              primaryTask
                ? "border-[var(--trace)] bg-[var(--signal-soft)] text-[var(--text-primary)]"
                : drawerOpen
                ? "border-[var(--trace)] bg-[var(--bg-hover)] text-[var(--text-primary)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
            )}
          >
            {primaryTask ? (
              <Loader2 className="w-3.5 h-3.5 shrink-0 text-[var(--trace)] animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
            <div className="min-w-0 flex-1 text-left">
              {primaryTask ? (
                <>
                  <div className="text-[10px] font-mono-tech truncate flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-[var(--text-primary)]">
                      {primaryTask.title}
                    </span>
                    <span className="shrink-0 text-[var(--trace)] font-bold">
                      {primaryTask.progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[var(--bg-panel-alt)] mt-1 overflow-hidden">
                    <div
                      className="h-full progress-stripe-active transition-[width] duration-150"
                      style={{ width: `${Math.max(4, primaryTask.progress)}%` }}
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
});

export function ToastBanner({
  message,
  onClose,
}: {
  message: string | null;
  onClose: () => void;
}) {
  if (!message) return null;
  return (
    <div className="fixed top-15 right-5 z-50 px-3.5 py-2 glass-industrial border-l-2 border-l-[var(--trace)] shadow-2xl flex items-center gap-3 text-xs">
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
