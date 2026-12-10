export type ThemeMode = "system" | "dark" | "light";
export type UiLanguage = "zh-CN" | "en-US";
export type GameLanguageOption =
  | "auto"
  | "zh_cn"
  | "zh_tw"
  | "en_us"
  | "ja_jp"
  | "ko_kr"
  | "fr_fr"
  | "de_de"
  | "ru_ru";

export const GAME_LANGUAGE_CHOICES: Array<{ id: GameLanguageOption; label: string }> = [
  { id: "auto", label: "跟随启动器语言 / Follow Launcher" },
  { id: "zh_cn", label: "简体中文 (zh_cn)" },
  { id: "zh_tw", label: "繁體中文 (zh_tw)" },
  { id: "en_us", label: "English (US) (en_us)" },
  { id: "ja_jp", label: "日本語 (ja_jp)" },
  { id: "ko_kr", label: "한국어 (ko_kr)" },
  { id: "fr_fr", label: "Français (fr_fr)" },
  { id: "de_de", label: "Deutsch (de_de)" },
  { id: "ru_ru", label: "Русский (ru_ru)" },
];

export function resolveEffectiveGameLang(
  gameLang: GameLanguageOption,
  uiLang: UiLanguage
): string {
  if (gameLang !== "auto") return gameLang;
  return uiLang === "en-US" ? "en_us" : "zh_cn";
}

export const UI_TEXT = {
  "zh-CN": {
    navHome: "指挥台",
    navInstances: "实例库",
    navDiscover: "资源库",
    navScreenshots: "影像档",
    navMultiplayer: "联机",
    navConsole: "日志",
    navSettings: "系统",
    searchPlaceholder: "检索模组 / 整合包...",
    notLoggedIn: "未登录",
    clickAddAccount: "点击添加账号",
    themeSystem: "跟随系统",
    themeDark: "深碳黑",
    themeLight: "工业冷白",
    themeShortSystem: "自动",
    themeShortDark: "深碳",
    themeShortLight: "浅纸",
    launch: "立即启动",
    abort: "终止运行",
    noInstance: "未选择实例",
    downloadQueue: "下载队列",
    settingsTitle: "系统设置",
    appearanceSection: "外观与语言",
    themeLabel: "界面主题",
    themeDesc: "支持跟随 Windows 深浅色模式自动切换，或手动锁定深碳黑 / 工业冷白",
    uiLangLabel: "启动器语言",
    uiLangDesc: "切换启动器界面显示语言",
    gameLangSection: "游戏语言",
    gameLangLabel: "默认游戏语言",
    gameLangDesc: "用于实例首次启动。已经游玩过的实例会保留游戏内语言。",
  },
  "en-US": {
    navHome: "Console",
    navInstances: "Instances",
    navDiscover: "Discover",
    navScreenshots: "Gallery",
    navMultiplayer: "Tunnel",
    navConsole: "Logs",
    navSettings: "Settings",
    searchPlaceholder: "Search mods / modpacks...",
    notLoggedIn: "Signed Out",
    clickAddAccount: "Add Account",
    themeSystem: "System",
    themeDark: "Dark Carbon",
    themeLight: "Light Paper",
    themeShortSystem: "Auto",
    themeShortDark: "Dark",
    themeShortLight: "Light",
    launch: "LAUNCH",
    abort: "ABORT",
    noInstance: "No Instance",
    downloadQueue: "Downloads",
    settingsTitle: "Settings",
    appearanceSection: "Appearance & Language",
    themeLabel: "Theme Mode",
    themeDesc: "Automatically follow OS light/dark preference or lock to Dark Carbon / Light Paper.",
    uiLangLabel: "Launcher Language",
    uiLangDesc: "Switch launcher interface display language.",
    gameLangSection: "Game Language",
    gameLangLabel: "Default Game Language",
    gameLangDesc: "Applied on an instance's first launch. Existing instances keep their in-game language.",
  },
} as const;
