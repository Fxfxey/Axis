import { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Layers,
  Moon,
  Play,
  Search,
  Settings,
  Sun,
  Terminal,
  User,
  X,
} from "lucide-react";
import { InstanceItem } from "@/data/mockData";
import { NavTab } from "@/components/TopRulerBar";
import { cn } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  instances: InstanceItem[];
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onSelectTab: (tab: NavTab) => void;
  onLaunchInstance: (id: string) => void;
  onSearchModrinth: (query: string) => void;
}

interface CommandAction {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: typeof Play;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  instances,
  theme,
  onToggleTheme,
  onSelectTab,
  onLaunchInstance,
  onSearchModrinth,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<CommandAction[]>(() => {
    const list: CommandAction[] = [];

    if (query.trim()) {
      list.push({
        id: "search-modrinth",
        group: "MODRINTH",
        label: `在资源中心搜索 “${query.trim()}”`,
        hint: "实时检索 Mod / 整合包 / 光影",
        icon: Compass,
        run: () => onSearchModrinth(query.trim()),
      });
    }

    instances.forEach((inst, idx) => {
      list.push({
        id: `launch-${inst.id}`,
        group: "DEPLOY",
        label: `立即启动：${inst.name}`,
        hint: `U-0${idx + 1} · MC ${inst.mcVersion} ${inst.loader}`,
        icon: Play,
        run: () => onLaunchInstance(inst.id),
      });
    });

    list.push(
      {
        id: "nav-instances",
        group: "NAV",
        label: "打开 02 实例库",
        hint: "管理隔离实例与新建",
        icon: Layers,
        run: () => onSelectTab("instances"),
      },
      {
        id: "nav-accounts",
        group: "NAV",
        label: "打开 3D 皮肤工作室与账号",
        hint: "更换皮肤、披风与登录账号",
        icon: User,
        run: () => onSelectTab("accounts"),
      },
      {
        id: "nav-console",
        group: "NAV",
        label: "打开 06 实时日志与崩溃诊断",
        hint: "分析 crash-report 与 JVM 输出",
        icon: Terminal,
        run: () => onSelectTab("console"),
      },
      {
        id: "nav-settings",
        group: "NAV",
        label: "打开 07 系统设置",
        hint: "BMCLAPI 镜像测速与 Java 管理",
        icon: Settings,
        run: () => onSelectTab("settings"),
      },
      {
        id: "toggle-theme",
        group: "SYSTEM",
        label: theme === "dark" ? "切换为终末地工业冷灰白主题" : "切换为深碳黑主题",
        hint: "双模配色切换",
        icon: theme === "dark" ? Sun : Moon,
        run: () => onToggleTheme(),
      }
    );

    const kw = query.trim().toLowerCase();
    if (!kw) return list;
    return list.filter(
      (a) =>
        a.id === "search-modrinth" ||
        a.label.toLowerCase().includes(kw) ||
        a.hint.toLowerCase().includes(kw)
    );
  }, [query, instances, theme, onLaunchInstance, onSearchModrinth, onSelectTab, onToggleTheme]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (item?: CommandAction) => {
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl glass-industrial border-[var(--signal)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-[var(--border-hairline)] bg-[var(--bg-panel-alt)]">
          <Search className="w-4 h-4 text-[var(--signal)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(actions.length - 1, i + 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              }
              if (e.key === "Enter") {
                e.preventDefault();
                execute(actions[activeIdx]);
              }
            }}
            placeholder="输入命令、实例名称或直接搜索 Modrinth 模组..."
            className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto lumina-scroll divide-y divide-[var(--border-hairline)]">
          {actions.map((item, idx) => {
            const Icon = item.icon;
            const selected = idx === activeIdx;
            return (
              <button
                key={item.id}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => execute(item)}
                className={cn(
                  "w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer",
                  selected ? "bg-[var(--signal-soft)]" : "hover:bg-[var(--bg-hover)]"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-tech text-[9px] px-1.5 py-0.5 border border-[var(--border-hairline)] text-[var(--text-muted)] shrink-0">
                    {item.group}
                  </span>
                  <Icon className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                  <span className="text-xs font-semibold truncate">{item.label}</span>
                </div>
                <span className="text-[11px] font-mono-tech text-[var(--text-muted)] shrink-0">
                  {item.hint}
                </span>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-panel-alt)] flex items-center justify-between text-[10px] font-mono-tech text-[var(--text-muted)]">
          <span>↑↓ 选择 · ENTER 执行 · ESC 关闭</span>
          <span>LUMINA COMMAND DECK</span>
        </div>
      </div>
    </div>
  );
}
