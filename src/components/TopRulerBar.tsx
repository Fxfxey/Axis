import { Minus, Monitor, Moon, Search, Square, Sun, X } from "lucide-react";
import { AccountItem } from "@/data/mockData";
import { ThemeMode, UI_TEXT, UiLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type NavTab =
  | "home"
  | "instances"
  | "discover"
  | "screenshots"
  | "multiplayer"
  | "accounts"
  | "console"
  | "settings";

interface TopRulerBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeAccount: AccountItem | null;
  themeMode: ThemeMode;
  onCycleThemeMode: () => void;
  uiLanguage: UiLanguage;
  searchQuery: string;
  onSearchChange: (v: string) => void;
  hasWarningLog: boolean;
}

async function handleWindowAction(action: "minimize" | "toggleMaximize" | "close") {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const win = getCurrentWindow();
    if (action === "minimize") await win.minimize();
    if (action === "toggleMaximize") await win.toggleMaximize();
    if (action === "close") await win.close();
  } catch {
    // Browser preview mode
  }
}

export function TopRulerBar({
  activeTab,
  onSelectTab,
  activeAccount,
  themeMode,
  onCycleThemeMode,
  uiLanguage,
  searchQuery,
  onSearchChange,
  hasWarningLog,
}: TopRulerBarProps) {
  const t = UI_TEXT[uiLanguage];
  const tabs: { id: NavTab; label: string }[] = [
    { id: "home", label: t.navHome },
    { id: "instances", label: t.navInstances },
    { id: "discover", label: t.navDiscover },
    { id: "screenshots", label: t.navScreenshots },
    { id: "multiplayer", label: t.navMultiplayer },
    { id: "console", label: t.navConsole },
    { id: "settings", label: t.navSettings },
  ];
  return (
    <div className="shrink-0 z-30 select-none">
      <header
        data-tauri-drag-region
        className="h-12 flex items-stretch justify-between border-b border-[var(--border-hairline)] ef-cmd-bar"
      >
        {/* Left Brand Block */}
        <div
          data-tauri-drag-region
          className="flex items-center gap-2.5 px-4 border-r border-[var(--border-hairline)] shrink-0"
        >
          <div className="w-5 h-5 bg-[var(--signal)] text-[var(--signal-ink)] chamfer-sm flex items-center justify-center font-mono-tech text-[11px] font-extrabold">
            A
          </div>
          <div className="leading-none">
            <div className="text-xs font-bold tracking-[0.16em] uppercase text-[var(--text-primary)]">AXIS</div>
            <div className="text-[9px] font-mono-tech text-[var(--text-muted)] tracking-widest mt-0.5">
              v0.5.0-beta.1 // CONSOLE
            </div>
          </div>
        </div>

        {/* Center Industrial Ruler Navigation */}
        <nav className="flex items-stretch overflow-x-auto lumina-scroll">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  "relative px-4 flex items-center gap-1.5 border-r border-[var(--border-hairline)] text-xs font-medium transition-colors cursor-pointer shrink-0",
                  active
                    ? "bg-[var(--signal)] text-[var(--signal-ink)] font-bold"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                )}
              >
                <span>{tab.label}</span>
                {tab.id === "console" && hasWarningLog && (
                  <span
                    className={cn(
                      "w-1.5 h-1.5 inline-block",
                      active ? "bg-[var(--signal-ink)]" : "bg-[var(--trace)]"
                    )}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Tools: Quick Search + Account Chip + Theme + Window Controls */}
        <div className="flex items-center ml-auto">
          <div className="hidden lg:flex items-center px-3 border-l border-[var(--border-hairline)] h-full">
            <div className="relative w-44">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full h-7 pl-7 pr-2 text-[11px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--trace)] transition-colors"
              />
            </div>
          </div>

          {/* Account Chip */}
          <button
            onClick={() => onSelectTab("accounts")}
            className={cn(
              "h-full px-3 border-l border-[var(--border-hairline)] flex items-center gap-2 transition-colors cursor-pointer",
              activeTab === "accounts"
                ? "bg-[var(--signal)] text-[var(--signal-ink)]"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            )}
            title="账号与 3D 皮肤管理"
          >
            {activeAccount ? (
              <>
                <div
                  className="w-6 h-6 shrink-0 relative border border-[var(--border-strong)]"
                  style={{ backgroundColor: activeAccount.skinPrimary }}
                >
                  <div
                    className="absolute inset-x-0 top-0 h-1.5"
                    style={{ backgroundColor: activeAccount.skinSecondary }}
                  />
                  <div className="absolute top-2.5 left-1 w-1 h-1 bg-white" />
                  <div className="absolute top-2.5 right-1 w-1 h-1 bg-white" />
                </div>
                <div className="hidden sm:block text-left leading-tight">
                  <div className="text-[11px] font-semibold max-w-[84px] truncate">
                    {activeAccount.username}
                  </div>
                  <div
                    className={cn(
                      "text-[9px] font-mono-tech uppercase",
                      activeTab === "accounts" ? "text-[var(--signal-ink)]/75" : "text-[var(--text-muted)]"
                    )}
                  >
                    {activeAccount.type === "microsoft"
                      ? "MSA"
                      : activeAccount.type === "authlib"
                      ? "AUTHLIB"
                      : "LOCAL"}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-left leading-tight">
                <div className="text-[11px] font-semibold">{t.notLoggedIn}</div>
                <div
                  className={cn(
                    "text-[9px] font-mono-tech",
                    activeTab === "accounts" ? "text-[var(--signal-ink)]/75" : "text-[var(--text-muted)]"
                  )}
                >
                  {t.clickAddAccount}
                </div>
              </div>
            )}
          </button>

          {/* Theme Switcher (Cycles System -> Light -> Dark) */}
          <button
            onClick={onCycleThemeMode}
            className="h-full px-3 border-l border-[var(--border-hairline)] flex items-center gap-1.5 text-[11px] font-mono-tech text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            title="切换主题模式（跟随系统 / 工业冷白 / 深碳黑）"
            aria-label="切换主题模式"
          >
            {themeMode === "system" ? (
              <Monitor className="w-3.5 h-3.5" />
            ) : themeMode === "dark" ? (
              <Moon className="w-3.5 h-3.5" />
            ) : (
              <Sun className="w-3.5 h-3.5" />
            )}
            <span className="hidden xl:inline">
              {themeMode === "system"
                ? t.themeShortSystem
                : themeMode === "dark"
                ? t.themeShortDark
                : t.themeShortLight}
            </span>
          </button>

          {/* Window Controls */}
          <div className="flex items-stretch h-full border-l border-[var(--border-hairline)]">
            <button
              onClick={() => handleWindowAction("minimize")}
              className="w-10 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="最小化"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleWindowAction("toggleMaximize")}
              className="w-10 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="最大化"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              onClick={() => handleWindowAction("close")}
              className="w-10 flex items-center justify-center text-[var(--text-secondary)] hover:bg-[#b3261e] hover:text-white transition-colors cursor-pointer"
              aria-label="关闭"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>
      <div className="ef-tricolor-strip" />
    </div>
  );
}
