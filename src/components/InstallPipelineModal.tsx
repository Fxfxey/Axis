import { CheckCircle2, Circle, Loader2, Minimize2, X, AlertTriangle } from "lucide-react";
import { DownloadTask } from "@/data/mockData";
import { cn } from "@/lib/utils";

export interface InstallPipelineSpec {
  id: string;
  instanceName: string;
  mcVersion: string;
  loader: string;
  steps: Array<{
    taskId: string;
    label: string;
  }>;
  error?: string | null;
  finished?: boolean;
}

interface InstallPipelineModalProps {
  pipeline: InstallPipelineSpec | null;
  open: boolean;
  downloads: DownloadTask[];
  onMinimize: () => void;
  onClose: () => void;
}

export function InstallPipelineModal({
  pipeline,
  open,
  downloads,
  onMinimize,
  onClose,
}: InstallPipelineModalProps) {
  if (!pipeline || !open) return null;

  const taskMap = new Map(downloads.map((d) => [d.id, d]));

  const resolvedSteps = pipeline.steps.map((step) => {
    const task = taskMap.get(step.taskId);
    const status: "pending" | "downloading" | "completed" =
      task?.status === "completed"
        ? "completed"
        : task?.status === "downloading"
        ? "downloading"
        : pipeline.finished && !pipeline.error
        ? "completed"
        : "pending";
    return {
      ...step,
      status,
      progress: status === "completed" ? 100 : task?.progress ?? 0,
      subtitle:
        task?.subtitle ??
        (status === "completed" ? "已完成" : "等待前序步骤完成..."),
      speed: task?.speed ?? "",
    };
  });

  const doneCount = resolvedSteps.filter((s) => s.status === "completed").length;
  const totalCount = resolvedSteps.length;
  const overallPct = Math.round(
    resolvedSteps.reduce((acc, s) => acc + s.progress, 0) / Math.max(1, totalCount)
  );
  const allDone = doneCount === totalCount || Boolean(pipeline.finished);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
              DEPLOY_PIPELINE // 实例安装进度
            </div>
            <div className="text-sm font-extrabold truncate mt-0.5">
              {pipeline.instanceName} ({pipeline.mcVersion} · {pipeline.loader})
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={onMinimize}
              title="最小化到后台"
              aria-label="最小化到后台"
              className="h-8 px-2.5 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] text-xs flex items-center gap-1 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              后台运行
            </button>
            {allDone && (
              <button
                onClick={onClose}
                aria-label="关闭安装窗口"
                className="w-8 h-8 border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Overall Progress Summary */}
        <div className="px-5 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              {pipeline.error
                ? "安装中断"
                : allDone
                ? "全部安装步骤已完成"
                : `正在执行安装流程（已完成 ${doneCount} / ${totalCount} 步）`}
            </span>
            <span className="font-mono-tech font-bold text-[var(--text-primary)]">
              {overallPct}%
            </span>
          </div>
          <div className="h-2 w-full bg-[var(--bg-panel-alt)] overflow-hidden">
            <div
              className={cn(
                "h-full transition-[width] duration-200",
                allDone && !pipeline.error ? "bg-emerald-500" : "progress-stripe-active"
              )}
              style={{ width: `${Math.max(allDone ? 100 : 2, overallPct)}%` }}
            />
          </div>
        </div>

        {/* Complete Ordered Checklist */}
        <div className="divide-y divide-[var(--border-hairline)] max-h-[55vh] overflow-y-auto lumina-scroll">
          {resolvedSteps.map((step, idx) => (
            <div
              key={step.taskId}
              className={cn(
                "px-5 py-3.5 space-y-2 transition-colors",
                step.status === "downloading" && "bg-[var(--signal-soft)]/35",
                step.status === "pending" && "opacity-60"
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  {step.status === "completed" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  ) : step.status === "downloading" ? (
                    <Loader2 className="w-4 h-4 text-[var(--trace)] animate-spin shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold flex items-center gap-2">
                      <span className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                        {idx + 1}/{totalCount}
                      </span>
                      <span className="truncate">{step.label}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                      {step.subtitle}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={cn(
                      "font-mono-tech text-xs font-bold",
                      step.status === "completed"
                        ? "text-emerald-500"
                        : step.status === "downloading"
                        ? "text-[var(--trace)]"
                        : "text-[var(--text-muted)]"
                    )}
                  >
                    {step.status === "completed"
                      ? "完成"
                      : step.status === "downloading"
                      ? `${step.progress}%`
                      : "等待中"}
                  </div>
                  {step.status === "downloading" && step.speed && step.speed !== "0.0 MB/s" && (
                    <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                      {step.speed}
                    </div>
                  )}
                </div>
              </div>

              {step.status === "downloading" && (
                <div className="h-1.5 w-full bg-[var(--bg-canvas)] overflow-hidden">
                  <div
                    className="h-full progress-stripe-active transition-[width] duration-150"
                    style={{ width: `${Math.max(4, step.progress)}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Error Banner */}
        {pipeline.error && (
          <div className="px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--signal-soft)] flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-[var(--trace)] shrink-0 mt-0.5" />
            <div className="text-[var(--text-primary)] break-all">{pipeline.error}</div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-center justify-end gap-2">
          {allDone ? (
            <button
              onClick={onClose}
              className="h-8.5 px-5 chamfer-sm bg-[var(--signal)] text-[var(--signal-ink)] text-xs font-bold cursor-pointer"
            >
              完成并关闭
            </button>
          ) : (
            <button
              onClick={onMinimize}
              className="h-8.5 px-4 border border-[var(--border-strong)] hover:bg-[var(--bg-hover)] text-xs font-medium cursor-pointer"
            >
              最小化到后台继续
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
