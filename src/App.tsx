import { useEffect, useRef, useState } from "react";
import {
  AccountItem,
  DiscoverResource,
  DownloadTask,
  InstanceItem,
  JavaRuntime,
  LogEntry,
  ScreenshotItem,
} from "@/data/mockData";
import { CreateInstancePayload } from "@/components/CreateInstancePanel";
import { NavTab, TopRulerBar } from "@/components/TopRulerBar";
import { CommandDock, ToastBanner } from "@/components/CommandDock";
import { HomeView } from "@/components/HomeView";
import { InstancesView } from "@/components/InstancesView";
import { DiscoverView } from "@/components/DiscoverView";
import {
  ConsoleView,
  MultiplayerView,
  ScreenshotsView,
  SettingsView,
} from "@/components/ExtrasViews";
import { SkinStudioView } from "@/components/SkinStudioView";
import { CommandPalette } from "@/components/CommandPalette";
import {
  InstallPipelineModal,
  InstallPipelineSpec,
} from "@/components/InstallPipelineModal";
import {
  GameLanguageOption,
  resolveEffectiveGameLang,
  ThemeMode,
  UiLanguage,
} from "@/lib/i18n";
import {
  ImportedDotMcVersion,
  invokeBackupInstanceSave,
  invokeCheckModUpdates,
  invokeDeleteInstanceFolder,
  invokeDeleteInstanceMod,
  invokeGetConfigDir,
  invokeImportModpackBytes,
  invokeImportModpackPath,
  invokeInspectModpackBytes,
  invokeInspectModpackPath,
  invokeInstallJavaRuntime,
  invokeInstallLocalModBytes,
  invokeInstallModLoader,
  invokeLoadConfigFile,
  invokeNativeDownloadMod,
  invokeNativeLaunch,
  invokeRefreshMsAccount,
  invokeSaveConfigFile,
  invokeScanInstanceMods,
  invokeScanInstanceSaves,
  invokeScanLocalScreenshots,
  invokeStopInstance,
  invokeToggleInstanceMod,
  invokeUpdateInstanceMod,
  isTauriRuntime,
  loadPersistedState,
  LocalModInfo,
  LocalSaveInfo,
  ModrinthVersionFile,
  savePersistedState,
  scanLocalJavaRuntimes,
  subscribeNativeEvents,
} from "@/services/launcherApi";

function formatBytes(bytes: number): string {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${bytes} B`;
}

function formatDateMs(ms: number): string {
  if (!ms) return "-";
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")}`;
}

function mapLocalMod(m: LocalModInfo): InstanceItem["mods"][number] {
  return {
    id: `local-${m.filename}`,
    name: m.name,
    version: m.version,
    author: m.authors || "Unknown",
    enabled: m.enabled,
    source: "Modrinth",
    dependencies: m.dependencies,
    description: m.description,
    filename: m.filename,
    sha1: m.sha1,
    sizeBytes: m.size_bytes,
    path: m.path,
  };
}

function mapLocalSave(s: LocalSaveInfo): InstanceItem["saves"][number] {
  return {
    id: `save-${s.folder_name}`,
    name: s.folder_name,
    folderName: s.folder_name,
    mode: s.has_level_dat ? "Minecraft 世界" : "目录",
    lastPlayed: formatDateMs(s.last_modified_ms),
    size: formatBytes(s.size_bytes),
    sizeBytes: s.size_bytes,
    seed: s.folder_name,
    path: s.path,
    iconPath: s.icon_path ?? undefined,
  };
}

function nowTime() {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const saved = loadPersistedState<string>("v3:theme", "system");
    return saved === "dark" || saved === "light" || saved === "system" ? saved : "system";
  });
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );
  const resolvedTheme: "dark" | "light" =
    themeMode === "system" ? (systemPrefersDark ? "dark" : "light") : themeMode;

  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(() => {
    const saved = loadPersistedState<string>("v4:uiLanguage", "zh-CN");
    return saved === "en-US" ? "en-US" : "zh-CN";
  });
  const [gameLanguage, setGameLanguage] = useState<GameLanguageOption>(() =>
    loadPersistedState<GameLanguageOption>("v4:gameLanguage", "auto")
  );
  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [searchQuery, setSearchQuery] = useState("");

  const [instances, setInstances] = useState<InstanceItem[]>(() =>
    loadPersistedState("v3:instances", [])
  );
  const [selectedInstanceId, setSelectedInstanceId] = useState<string>(() =>
    loadPersistedState("v3:selectedInstanceId", "")
  );
  const [detailInstanceId, setDetailInstanceId] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<AccountItem[]>(() =>
    loadPersistedState("v3:accounts", [])
  );
  const [activeAccountId, setActiveAccountId] = useState<string>(() =>
    loadPersistedState("v3:activeAccountId", "")
  );

  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [downloadDrawerOpen, setDownloadDrawerOpen] = useState(false);
  const [installPipeline, setInstallPipeline] = useState<InstallPipelineSpec | null>(null);
  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [modpackDragHover, setModpackDragHover] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  const [javas, setJavas] = useState<JavaRuntime[]>([]);
  const [installingJavaId, setInstallingJavaId] = useState<string | null>(null);
  const [configDir, setConfigDir] = useState<string | null>(null);
  const [diskConfigReady, setDiskConfigReady] = useState(!isTauriRuntime());
  const [screenshots, setScreenshots] = useState<ScreenshotItem[]>([]);
  const [mirror, setMirror] = useState<string>(() =>
    loadPersistedState("v3:mirror", "BMCLAPI")
  );
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const [launchState, setLaunchState] = useState<{
    status: "idle" | "preparing" | "running";
    stageText: string;
    progress: number;
  }>({ status: "idle", stageText: "", progress: 0 });

  const toastTimer = useRef<number | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  };

  const appendLog = (level: LogEntry["level"], thread: string, message: string) => {
    setLogs((prev) => [
      ...prev.slice(-300),
      { id: `log-${Date.now()}-${Math.random()}`, time: nowTime(), level, thread, message },
    ]);
  };

  // Load & migrate config from `.lumina/config/*.json` on startup (Tauri runtime)
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let activeFlag = true;
    (async () => {
      const dir = await invokeGetConfigDir();
      if (activeFlag && dir) setConfigDir(dir);

      const [diskSettings, diskInstances, diskAccounts] = await Promise.all([
        invokeLoadConfigFile<{
          theme?: ThemeMode;
          uiLanguage?: UiLanguage;
          gameLanguage?: GameLanguageOption;
          mirror?: string;
          selectedInstanceId?: string;
          activeAccountId?: string;
        }>("settings"),
        invokeLoadConfigFile<InstanceItem[]>("instances"),
        invokeLoadConfigFile<AccountItem[]>("accounts"),
      ]);

      if (!activeFlag) return;

      if (diskSettings) {
        if (
          diskSettings.theme === "system" ||
          diskSettings.theme === "dark" ||
          diskSettings.theme === "light"
        ) {
          setThemeMode(diskSettings.theme);
        }
        if (diskSettings.uiLanguage === "zh-CN" || diskSettings.uiLanguage === "en-US") {
          setUiLanguage(diskSettings.uiLanguage);
        }
        if (diskSettings.gameLanguage) {
          setGameLanguage(diskSettings.gameLanguage);
        }
        if (diskSettings.mirror) setMirror(diskSettings.mirror);
        if (diskSettings.selectedInstanceId !== undefined)
          setSelectedInstanceId(diskSettings.selectedInstanceId);
        if (diskSettings.activeAccountId !== undefined)
          setActiveAccountId(diskSettings.activeAccountId);
      } else {
        await invokeSaveConfigFile("settings", {
          theme: themeMode,
          uiLanguage,
          gameLanguage,
          mirror,
          selectedInstanceId,
          activeAccountId,
        });
      }

      if (diskInstances) {
        setInstances(diskInstances);
        refreshScreenshots(diskInstances);
      } else {
        await invokeSaveConfigFile("instances", instances);
      }

      if (diskAccounts) {
        setAccounts(
          diskAccounts.map((a) =>
            a.type !== "offline" && a.skinDataUrl && !a.accountSkinDataUrl
              ? {
                  ...a,
                  accountSkinDataUrl: a.skinDataUrl,
                  accountSkinModel: a.skinModel ?? "default",
                  accountCapeId: a.capeId,
                }
              : a
          )
        );
      } else {
        await invokeSaveConfigFile("accounts", accounts);
      }

      setDiskConfigReady(true);
    })();
    return () => {
      activeFlag = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listen to OS light/dark theme changes in real time for "system" mode
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(resolvedTheme);
    root.lang = uiLanguage;
    const timer = window.setTimeout(() => {
      savePersistedState("v3:theme", themeMode);
      savePersistedState("v4:uiLanguage", uiLanguage);
      savePersistedState("v4:gameLanguage", gameLanguage);
      savePersistedState("v3:mirror", mirror);
      savePersistedState("v3:selectedInstanceId", selectedInstanceId);
      savePersistedState("v3:activeAccountId", activeAccountId);
      if (diskConfigReady) {
        invokeSaveConfigFile("settings", {
          theme: themeMode,
          uiLanguage,
          gameLanguage,
          mirror,
          selectedInstanceId,
          activeAccountId,
        });
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    themeMode,
    resolvedTheme,
    uiLanguage,
    gameLanguage,
    mirror,
    selectedInstanceId,
    activeAccountId,
    diskConfigReady,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePersistedState("v3:instances", instances);
      if (diskConfigReady) {
        invokeSaveConfigFile("instances", instances);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [instances, diskConfigReady]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePersistedState("v3:accounts", accounts);
      if (diskConfigReady) {
        invokeSaveConfigFile("accounts", accounts);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [accounts, diskConfigReady]);

  const refreshScreenshots = async (instList: InstanceItem[] = instances) => {
    const extraSources = instList
      .filter((i) => i.externalDirPath && i.externalDirPath.trim().length > 0)
      .map((i) => ({ instance_id: i.id, game_dir: i.externalDirPath! }));
    const raw = await invokeScanLocalScreenshots(extraSources);
    const nameMap = new Map(instList.map((i) => [i.id, i.name]));
    setScreenshots(
      raw.map((r, i) => ({
        id: `shot-${i}-${r.filename}-${r.modified_ms}`,
        title: r.filename,
        instanceId: r.instance_id,
        instanceName: nameMap.get(r.instance_id) ?? r.instance_id,
        takenAt: formatDateMs(r.modified_ms),
        resolution: formatBytes(r.size_bytes),
        shader: "PNG",
        gradient: "",
        path: r.path,
        modifiedMs: r.modified_ms,
      }))
    );
  };

  const refreshInstanceDisk = async (instId: string) => {
    if (!isTauriRuntime()) return;
    const target = instances.find((i) => i.id === instId);
    if (!target) return;
    try {
      const [diskMods, diskSaves] = await Promise.all([
        invokeScanInstanceMods(target.id, target.externalDirPath),
        invokeScanInstanceSaves(target.id, target.externalDirPath),
      ]);
      const mappedMods = diskMods.map(mapLocalMod);
      const mappedSaves = diskSaves.map(mapLocalSave);
      setInstances((prev) =>
        prev.map((inst) =>
          inst.id !== instId
            ? inst
            : {
                ...inst,
                modCount: mappedMods.length,
                mods: mappedMods,
                saves: mappedSaves,
              }
        )
      );
      await refreshScreenshots();
    } catch (err) {
      appendLog("WARN", "Axis/Disk", `扫描实例磁盘失败: ${String(err)}`);
    }
  };

  useEffect(() => {
    scanLocalJavaRuntimes().then(setJavas);
    refreshScreenshots(instances);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to real Rust backend events with 100ms batching to eliminate IPC render storms
  useEffect(() => {
    let cleanup = () => {};
    const pendingDownloads = new Map<string, DownloadTask>();
    const pendingLogs: LogEntry[] = [];
    let flushTimer: number | null = null;

    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        if (pendingDownloads.size > 0) {
          const updates = new Map(pendingDownloads);
          pendingDownloads.clear();
          setDownloads((prev) => {
            const next = [...prev];
            for (const [id, task] of updates) {
              const idx = next.findIndex((t) => t.id === id);
              if (idx >= 0) next[idx] = task;
              else next.unshift(task);
            }
            return next;
          });
        }
        if (pendingLogs.length > 0) {
          const batch = pendingLogs.splice(0, pendingLogs.length);
          setLogs((prev) => [...prev.slice(-(300 - Math.min(batch.length, 250))), ...batch]);
        }
      }, 100);
    };

    subscribeNativeEvents({
      onDownloadProgress: (ev) => {
        pendingDownloads.set(ev.task_id, {
          id: ev.task_id,
          title: ev.title,
          subtitle:
            ev.subtitle ||
            (ev.status === "completed" ? "校验通过" : "正在下载与校验..."),
          progress: ev.progress,
          speed: `${ev.speed_mbps.toFixed(1)} MB/s`,
          mirror,
          status: ev.status === "completed" ? "completed" : "downloading",
        });
        scheduleFlush();
      },
      onGameLog: (ev) => {
        const lvl = ev.level === "ERROR" || ev.level === "WARN" ? ev.level : "INFO";
        pendingLogs.push({
          id: `log-${Date.now()}-${Math.random()}`,
          time: nowTime(),
          level: lvl,
          thread: ev.thread,
          message: ev.message,
        });
        scheduleFlush();
      },
      onGameExited: (ev) => {
        setLaunchState({ status: "idle", stageText: "", progress: 0 });
        appendLog(
          ev.exit_code === 0 ? "INFO" : "WARN",
          "Axis/Proc",
          `游戏进程已退出 (exit_code=${ev.exit_code})`
        );
        if (ev.exit_code !== 0) {
          notify(`游戏退出 (代码 ${ev.exit_code})，可前往「06 日志」查看详情`);
        }
      },
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      if (flushTimer !== null) window.clearTimeout(flushTimer);
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirror]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const selectedIndex = Math.max(
    0,
    instances.findIndex((i) => i.id === selectedInstanceId)
  );
  const selectedInstance = instances[selectedIndex] ?? instances[0] ?? null;
  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  const handleLaunchOrStop = (overrideInstanceId?: string) => {
    const target = overrideInstanceId
      ? instances.find((i) => i.id === overrideInstanceId) ?? selectedInstance
      : selectedInstance;

    if (!target) {
      notify("请先在「02 实例库」新建或导入一个实例");
      setActiveTab("instances");
      return;
    }

    if (overrideInstanceId) {
      setSelectedInstanceId(overrideInstanceId);
    }

    if (launchState.status === "running") {
      invokeStopInstance(target.id).catch((err) => {
        appendLog("WARN", "Axis/Proc", `终止进程返回异常：${String(err)}`);
      });
      setLaunchState({ status: "idle", stageText: "", progress: 0 });
      appendLog("INFO", "Axis/Proc", `已终止实例 [${target.name}] 的游戏进程。`);
      notify(`已终止运行「${target.name}」`);
      return;
    }

    if (launchState.status === "preparing") return;

    if (!isTauriRuntime()) {
      notify("浏览器预览模式无法拉起本地 Java，请运行 lumina-launcher.exe 启动游戏");
      return;
    }

    const playerName = activeAccount?.username || "Player";
    const playerUuid = activeAccount?.uuid || "00000000-0000-3000-8000-000000000001";
    const matchedJava = target.javaPath || javas.find((j) => j.installed)?.path || "javaw";

    setLaunchState({ status: "preparing", stageText: "校验凭证与资源", progress: 0 });
    setDownloadDrawerOpen(true);
    appendLog("INFO", "Axis/Deploy", `开始准备启动 [${target.name}] (MC ${target.mcVersion})...`);

    (async () => {
      let launchToken = activeAccount?.accessToken || "offline";
      let launchName = playerName;
      let launchUuid = playerUuid;

      // Silent refresh Microsoft OAuth2 token if missing or expiring within 10 minutes
      if (
        activeAccount?.type === "microsoft" &&
        activeAccount.refreshToken &&
        (!activeAccount.accessToken ||
          !activeAccount.expiresAtMs ||
          Date.now() + 600_000 >= activeAccount.expiresAtMs)
      ) {
        try {
          appendLog("INFO", "Axis/Auth", "正在静默续期微软正版访问令牌...");
          const refreshed = await invokeRefreshMsAccount(activeAccount.refreshToken);
          if (refreshed) {
            launchToken = refreshed.access_token;
            launchName = refreshed.username;
            launchUuid = refreshed.uuid;
            setAccounts((prev) =>
              prev.map((a) =>
                a.id === activeAccount.id
                  ? {
                      ...a,
                      username: refreshed.username,
                      uuid: refreshed.uuid,
                      accessToken: refreshed.access_token,
                      refreshToken: refreshed.refresh_token ?? a.refreshToken,
                      expiresAtMs: refreshed.expires_at_ms ?? undefined,
                      skinDataUrl: refreshed.skin_url ?? a.skinDataUrl,
                    }
                  : a
              )
            );
          }
        } catch (err) {
          appendLog("WARN", "Axis/Auth", `静默续期失败，将尝试使用现有令牌: ${String(err)}`);
        }
      }

      return invokeNativeLaunch({
        instance_id: target.id,
        mc_version: target.mcVersion,
        loader: target.loader,
        loader_version: target.loaderVersion !== "-" ? target.loaderVersion : undefined,
        java_path: matchedJava,
        memory_mb: target.memoryMb,
        username: launchName,
        uuid: launchUuid,
        access_token: launchToken,
        auth_type: activeAccount?.type ?? "offline",
        authlib_server: activeAccount?.serverUrl || activeAccount?.serverName,
        external_dir_path: target.externalDirPath,
        mirror,
        game_language: resolveEffectiveGameLang(gameLanguage, uiLanguage),
      });
    })()
      .then((pid) => {
        setLaunchState({ status: "running", stageText: "运行中", progress: 100 });
        appendLog("INFO", "Axis/Rust", `Java 进程已拉起 (PID=${pid ?? "?"})`);
        notify(`「${target.name}」已启动`);
      })
      .catch((err) => {
        setLaunchState({ status: "idle", stageText: "", progress: 0 });
        appendLog("ERROR", "Axis/Rust", String(err));
        notify(`启动失败：${String(err)}`);
      });
  };

  const handleInstallResource = (
    res: DiscoverResource,
    targetId: string,
    versionFile?: ModrinthVersionFile
  ) => {
    const targetInst = instances.find((i) => i.id === targetId);
    if (!targetInst) {
      notify("请先创建一个实例后再装载模组");
      return;
    }

    if (res.category !== "modpack") {
      setInstances((prev) =>
        prev.map((inst) => {
          if (inst.id !== targetId) return inst;
          if (inst.mods.some((m) => m.name === res.name)) return inst;
          return {
            ...inst,
            modCount: inst.modCount + 1,
            mods: [
              {
                id: `mod-${Date.now()}`,
                name: res.name,
                version: versionFile?.versionNumber ?? "Latest",
                author: res.author,
                enabled: true,
                source: res.source,
                description: res.summary,
              },
              ...inst.mods,
            ],
          };
        })
      );
    }

    if (isTauriRuntime() && versionFile?.downloadUrl) {
      setDownloadDrawerOpen(true);
      invokeNativeDownloadMod({
        taskId: `mod-${Date.now()}`,
        instanceId: targetId,
        externalDirPath: targetInst.externalDirPath,
        filename: versionFile.filename,
        url: versionFile.downloadUrl,
        sha1: versionFile.sha1,
        mirror,
      })
        .then(() => {
          notify(`已下载并装载「${res.name}」到 ${targetInst.name}`);
          refreshInstanceDisk(targetId);
        })
        .catch((err) => {
          appendLog("ERROR", "Downloader", String(err));
          notify(`下载失败：${String(err)}`);
        });
    } else {
      notify(`已记录「${res.name}」至 ${targetInst.name}`);
    }
  };

  const handleCreateInstance = (payload: CreateInstancePayload) => {
    const {
      name,
      mcVersion,
      loader,
      loaderVersion,
      gameDirMode,
      externalDirPath,
      iconDataUrl,
      presetIcon,
    } = payload;
    const isModernJava21 = /^1\.(20\.[5-9]|2[1-9])|^[2-9]\d\./.test(mcVersion);
    const newInst: InstanceItem = {
      id: `inst-${Date.now()}`,
      name,
      mcVersion,
      loader,
      loaderVersion: loader === "Vanilla" ? "-" : loaderVersion || "Latest",
      javaVersion: isModernJava21 ? "Java 21+" : "Java 17",
      memoryMb: 4096,
      playTimeHours: 0,
      lastPlayed: "刚创建",
      modCount: 0,
      bannerGradient:
        "radial-gradient(circle at 80% 20%, rgba(217,255,0,0.26), transparent 55%), linear-gradient(135deg, #101216 0%, #1c2028 100%)",
      accentColor: "#d9ff00",
      iconDataUrl,
      presetIcon,
      gameDirMode,
      externalDirPath,
      tag: gameDirMode === "external" ? "外部目录" : "隔离实例",
      description:
        gameDirMode === "external" && externalDirPath
          ? `挂载目录：${externalDirPath} · ${mcVersion} (${loader})`
          : `独立隔离的 ${mcVersion} (${loader}) 实例，底层共享 assets 与 libraries。`,
      mods: [],
      saves: [],
    };
    setInstances((prev) => [newInst, ...prev]);
    setSelectedInstanceId(newInst.id);

    if (isTauriRuntime()) {
      const steps: InstallPipelineSpec["steps"] = [
        { taskId: `meta-${mcVersion}`, label: `拉取 Minecraft ${mcVersion} 版本元数据` },
        { taskId: `client-${mcVersion}`, label: `下载 Minecraft ${mcVersion} 核心 JAR` },
        { taskId: `libs-${mcVersion}`, label: `校验并补全运行依赖库` },
        { taskId: `assets-${mcVersion}`, label: `下载并校验游戏资产文件` },
      ];
      if (loader !== "Vanilla") {
        steps.push({
          taskId: `loader-${loader}-${mcVersion}`,
          label: `安装 ${loader} 加载器与补丁处理器`,
        });
      }
      setInstallPipeline({
        id: newInst.id,
        instanceName: name,
        mcVersion,
        loader,
        steps,
        error: null,
        finished: false,
      });
      setPipelineModalOpen(true);

      const bestJava = javas.find((j) => j.installed)?.path;
      invokeInstallModLoader({
        mcVersion,
        loader,
        loaderVersion: loader === "Vanilla" ? undefined : loaderVersion,
        mirror,
        javaPath: bestJava,
      })
        .then((res) => {
          setInstallPipeline((prev) =>
            prev && prev.id === newInst.id ? { ...prev, finished: true } : prev
          );
          if (res) {
            setInstances((prev) =>
              prev.map((inst) =>
                inst.id === newInst.id
                  ? { ...inst, loaderVersion: res.loader_version }
                  : inst
              )
            );
            notify(res.message);
          }
        })
        .catch((err) => {
          const msg = String(err);
          setInstallPipeline((prev) =>
            prev && prev.id === newInst.id ? { ...prev, error: msg, finished: true } : prev
          );
          appendLog("ERROR", "Installer", msg);
          notify(`核心/加载器安装提示：${msg}`);
        });
    }
    notify(`已创建实例「${name}」，正在部署 ${mcVersion} (${loader})`);
  };

  const startModpackImport = async (
    preview: {
      format: string;
      name: string;
      version_id: string;
      summary: string;
      mc_version: string;
      loader: string;
      loader_version: string;
      client_file_count: number;
    },
    runner: (instanceId: string, bestJava?: string) => Promise<{
      loader_version: string;
      downloaded_files: number;
      message: string;
    } | null>
  ) => {
    const instId = `pack-${Date.now()}`;
    const mcVer = preview.mc_version;
    const loaderVal = (preview.loader as InstanceItem["loader"]) || "Vanilla";
    const isModernJava21 = /^1\.(20\.[5-9]|2[1-9])|^[2-9]\d\./.test(mcVer);

    const newInst: InstanceItem = {
      id: instId,
      name: preview.name,
      mcVersion: mcVer,
      loader: loaderVal,
      loaderVersion: preview.loader_version || "-",
      javaVersion: isModernJava21 ? "Java 21+" : "Java 17",
      memoryMb: 6144,
      playTimeHours: 0,
      lastPlayed: "刚导入",
      modCount: preview.client_file_count,
      bannerGradient:
        "radial-gradient(circle at 80% 20%, rgba(217,255,0,0.26), transparent 55%), linear-gradient(135deg, #101216 0%, #1c2028 100%)",
      accentColor: "#d9ff00",
      gameDirMode: "isolated",
      tag: preview.format === "mrpack" ? "MRPACK" : "CURSEFORGE",
      description:
        preview.summary ||
        `导入自 ${preview.format.toUpperCase()} 整合包（${mcVer} · ${loaderVal}）`,
      mods: [],
      saves: [],
    };

    setInstances((prev) => [newInst, ...prev]);
    setSelectedInstanceId(instId);
    setActiveTab("instances");

    const steps: InstallPipelineSpec["steps"] = [
      { taskId: `modpack-extract-${instId}`, label: `解压整合包与覆写配置` },
      { taskId: `meta-${mcVer}`, label: `拉取 Minecraft ${mcVer} 版本元数据` },
      { taskId: `client-${mcVer}`, label: `下载 Minecraft ${mcVer} 核心 JAR` },
      { taskId: `libs-${mcVer}`, label: `校验并补全运行依赖库` },
      { taskId: `assets-${mcVer}`, label: `下载并校验游戏资产文件` },
    ];
    if (loaderVal !== "Vanilla") {
      steps.push({
        taskId: `loader-${loaderVal}-${mcVer}`,
        label: `安装 ${loaderVal} 加载器与补丁处理器`,
      });
    }
    steps.push({
      taskId: `modpack-files-${instId}`,
      label: `下载整合包模组与资源文件 (${preview.client_file_count} 项)`,
    });

    setInstallPipeline({
      id: instId,
      instanceName: preview.name,
      mcVersion: mcVer,
      loader: loaderVal,
      steps,
      error: null,
      finished: false,
    });
    setPipelineModalOpen(true);

    const bestJava = javas.find((j) => j.installed)?.path;
    try {
      const res = await runner(instId, bestJava);
      setInstallPipeline((prev) =>
        prev && prev.id === instId ? { ...prev, finished: true } : prev
      );
      if (res) {
        setInstances((prev) =>
          prev.map((inst) =>
            inst.id === instId
              ? {
                  ...inst,
                  loaderVersion: res.loader_version,
                  modCount: res.downloaded_files || inst.modCount,
                }
              : inst
          )
        );
        notify(res.message);
      }
    } catch (err) {
      const msg = String(err);
      setInstallPipeline((prev) =>
        prev && prev.id === instId ? { ...prev, error: msg, finished: true } : prev
      );
      appendLog("ERROR", "Modpack", msg);
      notify(`整合包导入失败：${msg}`);
    }
  };

  const handleImportModpackPath = async (filePath: string) => {
    if (!isTauriRuntime()) {
      notify("请在原生桌面窗口中拖入整合包");
      return;
    }
    try {
      const preview = await invokeInspectModpackPath(filePath);
      if (!preview) return;
      await startModpackImport(preview, (instId, bestJava) =>
        invokeImportModpackPath({
          instanceId: instId,
          filePath,
          mirror,
          javaPath: bestJava,
        })
      );
    } catch (err) {
      appendLog("ERROR", "Modpack", String(err));
      notify(`识别整合包失败：${String(err)}`);
    }
  };

  const handleImportModpackFile = async (file: File) => {
    if (!isTauriRuntime()) {
      notify(`浏览器预览模式无法写入磁盘：${file.name}`);
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const bytes = Array.from(new Uint8Array(buf));
      const preview = await invokeInspectModpackBytes(file.name, bytes);
      if (!preview) return;
      await startModpackImport(preview, (instId, bestJava) =>
        invokeImportModpackBytes({
          instanceId: instId,
          filename: file.name,
          bytes,
          mirror,
          javaPath: bestJava,
        })
      );
    } catch (err) {
      appendLog("ERROR", "Modpack", String(err));
      notify(`识别整合包失败：${String(err)}`);
    }
  };

  // Global native Tauri file drag-and-drop listener for `.mrpack` / `.zip` modpacks
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;
    (async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        unlisten = await getCurrentWindow().onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            const hasPack =
              "paths" in payload &&
              Array.isArray(payload.paths) &&
              payload.paths.some((p) => /\.(mrpack|zip)$/i.test(p));
            if (hasPack) setModpackDragHover(true);
          } else if (payload.type === "leave") {
            setModpackDragHover(false);
          } else if (payload.type === "drop") {
            setModpackDragHover(false);
            const packPath = payload.paths.find((p) => /\.(mrpack|zip)$/i.test(p));
            if (packPath) {
              handleImportModpackPath(packPath);
            }
          }
        });
      } catch (err) {
        appendLog("WARN", "Axis/DragDrop", `注册全局拖放监听失败: ${String(err)}`);
      }
    })();
    return () => {
      unlisten?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirror, javas]);

  const handleImportDotMc = (items: ImportedDotMcVersion[]) => {
    const imported: InstanceItem[] = items.map((item, idx) => ({
      id: `imp-${Date.now()}-${idx}`,
      name: item.name,
      mcVersion: item.mc_version,
      loader: (item.loader as InstanceItem["loader"]) || "Vanilla",
      loaderVersion: "-",
      javaVersion: /^1\.(20\.[5-9]|2[1-9])|^[2-9]\d\./.test(item.mc_version)
        ? "Java 21+"
        : "Java 17",
      memoryMb: 4096,
      playTimeHours: 0,
      lastPlayed: "刚导入",
      modCount: item.mod_count,
      bannerGradient:
        "radial-gradient(circle at 80% 20%, rgba(217,255,0,0.22), transparent 55%), linear-gradient(135deg, #101216 0%, #1c2028 100%)",
      accentColor: "#d9ff00",
      gameDirMode: "external",
      externalDirPath: item.path,
      tag: "已导入",
      description: `外部挂载：${item.path}`,
      mods: [],
      saves: [],
    }));
    setInstances((prev) => [...imported, ...prev]);
    if (imported[0]) setSelectedInstanceId(imported[0].id);
    notify(`成功导入 ${imported.length} 个实例`);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (value.trim() && activeTab !== "discover") {
      setActiveTab("discover");
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden dot-matrix text-[var(--text-primary)]">
      <TopRulerBar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== "instances") setDetailInstanceId(null);
        }}
        activeAccount={activeAccount}
        themeMode={themeMode}
        onCycleThemeMode={() =>
          setThemeMode((m) =>
            m === "system" ? "light" : m === "light" ? "dark" : "system"
          )
        }
        uiLanguage={uiLanguage}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        hasWarningLog={logs.some((l) => l.level === "WARN" || l.level === "ERROR")}
      />

      <main className="flex-1 min-h-0 overflow-y-auto lumina-scroll p-5">
        <div className="max-w-[1360px] mx-auto h-full">
          {activeTab === "home" && (
            <HomeView
              instances={instances}
              selectedInstance={selectedInstance}
              activeAccount={activeAccount}
              onSelectInstance={setSelectedInstanceId}
              onOpenInstanceDetail={(id) => {
                setDetailInstanceId(id);
                setActiveTab("instances");
              }}
              onOpenInstancesPage={() => setActiveTab("instances")}
              onOpenAccounts={() => setActiveTab("accounts")}
              onOpenScreenshots={() => setActiveTab("screenshots")}
              onOpenDiscover={() => setActiveTab("discover")}
              onNotify={notify}
              screenshots={screenshots}
            />
          )}

          {activeTab === "instances" && (
            <InstancesView
              instances={instances}
              javas={javas}
              mirror={mirror}
              detailInstanceId={detailInstanceId}
              onOpenDetail={setDetailInstanceId}
              onSelectAndLaunch={(id) => handleLaunchOrStop(id)}
              onToggleMod={async (instId, modId) => {
                const targetInst = instances.find((i) => i.id === instId);
                const targetMod = targetInst?.mods.find((m) => m.id === modId);
                if (isTauriRuntime() && targetInst && targetMod?.filename) {
                  try {
                    const updated = await invokeToggleInstanceMod(
                      instId,
                      targetMod.filename,
                      targetInst.externalDirPath
                    );
                    if (updated) {
                      const mapped = mapLocalMod(updated);
                      setInstances((prev) =>
                        prev.map((inst) =>
                          inst.id !== instId
                            ? inst
                            : {
                                ...inst,
                                mods: inst.mods.map((m) =>
                                  m.id === modId ? { ...m, ...mapped } : m
                                ),
                              }
                        )
                      );
                      notify(`${mapped.enabled ? "已启用" : "已禁用"}模组：${mapped.name}`);
                      return;
                    }
                  } catch (err) {
                    notify(`切换模组状态失败：${String(err)}`);
                    return;
                  }
                }
                setInstances((prev) =>
                  prev.map((inst) =>
                    inst.id !== instId
                      ? inst
                      : {
                          ...inst,
                          mods: inst.mods.map((m) =>
                            m.id === modId ? { ...m, enabled: !m.enabled } : m
                          ),
                        }
                  )
                );
              }}
              onUpdateMod={async (instId, modId) => {
                const targetInst = instances.find((i) => i.id === instId);
                const targetMod = targetInst?.mods.find((m) => m.id === modId);
                if (
                  isTauriRuntime() &&
                  targetInst &&
                  targetMod?.filename &&
                  targetMod.updateDownloadUrl &&
                  targetMod.updateFilename
                ) {
                  setDownloadDrawerOpen(true);
                  try {
                    const updated = await invokeUpdateInstanceMod({
                      instanceId: instId,
                      externalDirPath: targetInst.externalDirPath,
                      oldFilename: targetMod.filename,
                      newFilename: targetMod.updateFilename,
                      downloadUrl: targetMod.updateDownloadUrl,
                      newSha1: targetMod.updateSha1 ?? "",
                      mirror,
                    });
                    if (updated) {
                      const mapped = mapLocalMod(updated);
                      setInstances((prev) =>
                        prev.map((inst) =>
                          inst.id !== instId
                            ? inst
                            : {
                                ...inst,
                                mods: inst.mods.map((m) =>
                                  m.id === modId ? { ...mapped, hasUpdate: false } : m
                                ),
                              }
                        )
                      );
                      notify(`已真实更新模组「${mapped.name}」至 v${mapped.version}`);
                      return;
                    }
                  } catch (err) {
                    appendLog("ERROR", "ModUpdater", String(err));
                    notify(`模组更新失败：${String(err)}`);
                    return;
                  }
                }
                setInstances((prev) =>
                  prev.map((inst) =>
                    inst.id !== instId
                      ? inst
                      : {
                          ...inst,
                          mods: inst.mods.map((m) =>
                            m.id === modId && m.latestVersion
                              ? { ...m, version: m.latestVersion, hasUpdate: false }
                              : m
                          ),
                        }
                  )
                );
                notify("模组已更新至最新版本");
              }}
              onDeleteMod={async (instId, modId) => {
                const targetInst = instances.find((i) => i.id === instId);
                const targetMod = targetInst?.mods.find((m) => m.id === modId);
                if (isTauriRuntime() && targetInst && targetMod?.filename) {
                  try {
                    await invokeDeleteInstanceMod(
                      instId,
                      targetMod.filename,
                      targetInst.externalDirPath
                    );
                  } catch (err) {
                    notify(`删除模组失败：${String(err)}`);
                    return;
                  }
                }
                setInstances((prev) =>
                  prev.map((inst) =>
                    inst.id !== instId
                      ? inst
                      : {
                          ...inst,
                          modCount: Math.max(0, inst.mods.length - 1),
                          mods: inst.mods.filter((m) => m.id !== modId),
                        }
                  )
                );
                notify(`已移除模组：${targetMod?.name ?? modId}`);
              }}
              onImportLocalMods={async (instId, files) => {
                const targetInst = instances.find((i) => i.id === instId);
                if (!targetInst) return;
                const jarFiles = Array.from(files).filter((f) =>
                  f.name.toLowerCase().endsWith(".jar")
                );
                if (jarFiles.length === 0) {
                  notify("请拖入或选择 .jar 格式的模组文件");
                  return;
                }
                if (!isTauriRuntime()) {
                  notify(`浏览器预览模式无法写入磁盘，已识别 ${jarFiles.length} 个 .jar`);
                  return;
                }
                let okCount = 0;
                for (const file of jarFiles) {
                  try {
                    const buf = await file.arrayBuffer();
                    await invokeInstallLocalModBytes(
                      instId,
                      file.name,
                      Array.from(new Uint8Array(buf)),
                      targetInst.externalDirPath
                    );
                    okCount += 1;
                  } catch (err) {
                    appendLog("ERROR", "ModImport", `${file.name}: ${String(err)}`);
                  }
                }
                await refreshInstanceDisk(instId);
                notify(`成功导入 ${okCount}/${jarFiles.length} 个本地模组`);
              }}
              onCheckModUpdates={async (instId) => {
                const targetInst = instances.find((i) => i.id === instId);
                if (!targetInst) return;
                const hashes = targetInst.mods
                  .map((m) => m.sha1)
                  .filter((h): h is string => Boolean(h));
                if (hashes.length === 0) {
                  notify("当前模组列表暂无本地 SHA1 哈希，请先点击「扫描磁盘」");
                  return;
                }
                try {
                  const updates = await invokeCheckModUpdates(
                    hashes,
                    targetInst.loader,
                    targetInst.mcVersion
                  );
                  const bySha1 = new Map(
                    updates.map((u) => [u.current_sha1.toLowerCase(), u])
                  );
                  setInstances((prev) =>
                    prev.map((inst) =>
                      inst.id !== instId
                        ? inst
                        : {
                            ...inst,
                            mods: inst.mods.map((m) => {
                              const hit = m.sha1
                                ? bySha1.get(m.sha1.toLowerCase())
                                : undefined;
                              return hit
                                ? {
                                    ...m,
                                    hasUpdate: true,
                                    latestVersion: hit.version_number,
                                    updateDownloadUrl: hit.download_url,
                                    updateFilename: hit.filename,
                                    updateSha1: hit.new_sha1,
                                  }
                                : { ...m, hasUpdate: false };
                            }),
                          }
                    )
                  );
                  notify(
                    updates.length > 0
                      ? `检测到 ${updates.length} 个模组有 Modrinth 新版本可更新`
                      : "所有已识别模组均已是最新版本"
                  );
                } catch (err) {
                  notify(`检查更新失败：${String(err)}`);
                }
              }}
              onRefreshInstanceDisk={refreshInstanceDisk}
              onBackupSave={async (instId, folderName) => {
                const targetInst = instances.find((i) => i.id === instId);
                if (!targetInst) return;
                if (!isTauriRuntime()) {
                  notify(`浏览器预览模式无法压缩本地存档：${folderName}`);
                  return;
                }
                try {
                  const res = await invokeBackupInstanceSave(
                    instId,
                    folderName,
                    targetInst.externalDirPath
                  );
                  if (res) {
                    notify(
                      `存档已归档备份：${res.backup_filename} (${formatBytes(res.size_bytes)})`
                    );
                  }
                } catch (err) {
                  notify(`存档备份失败：${String(err)}`);
                }
              }}
              onUpdateInstance={(instId, patch) => {
                setInstances((prev) =>
                  prev.map((inst) =>
                    inst.id === instId ? { ...inst, ...patch } : inst
                  )
                );
              }}
              onDuplicateInstance={(instId) => {
                const src = instances.find((i) => i.id === instId);
                if (!src) return;
                const copy: InstanceItem = {
                  ...src,
                  id: `inst-${Date.now()}`,
                  name: `${src.name} (副本)`,
                  lastPlayed: "刚复制",
                };
                setInstances((prev) => [copy, ...prev]);
                setDetailInstanceId(copy.id);
                setSelectedInstanceId(copy.id);
                notify(`已复制实例：${copy.name}`);
              }}
              onDeleteInstance={async (instId, deleteFiles) => {
                const target = instances.find((i) => i.id === instId);
                if (deleteFiles && !target?.externalDirPath) {
                  try {
                    await invokeDeleteInstanceFolder(instId);
                  } catch (err) {
                    notify(`删除本地目录失败：${String(err)}`);
                  }
                }
                setInstances((prev) => prev.filter((i) => i.id !== instId));
                if (detailInstanceId === instId) setDetailInstanceId(null);
                if (selectedInstanceId === instId) setSelectedInstanceId("");
                notify(`已删除实例「${target?.name ?? instId}」`);
              }}
              onCreateInstance={handleCreateInstance}
              onImportDotMc={handleImportDotMc}
              onImportModpackFile={handleImportModpackFile}
              onNotify={notify}
              screenshots={screenshots}
            />
          )}

          {activeTab === "discover" && (
            <DiscoverView
              instances={instances}
              globalQuery={searchQuery}
              onInstallResource={handleInstallResource}
            />
          )}

          {activeTab === "screenshots" && (
            <ScreenshotsView
              screenshots={screenshots}
              instances={instances}
              onRefreshScreenshots={() => {
                refreshScreenshots().then(() => notify("已重新扫描本地截图目录"));
              }}
              onNotify={notify}
            />
          )}

          {activeTab === "multiplayer" && <MultiplayerView onNotify={notify} />}

          {activeTab === "accounts" && (
            <SkinStudioView
              accounts={accounts}
              activeAccountId={activeAccountId}
              mirror={mirror}
              onSelectAccount={(id) => {
                setActiveAccountId(id);
                notify("已切换当前游戏账号");
              }}
              onUpdateAccountSkin={(accountId, patch) => {
                setAccounts((prev) =>
                  prev.map((a) => (a.id === accountId ? { ...a, ...patch } : a))
                );
              }}
              onAddOrUpdateAccount={(acc) => {
                setAccounts((prev) => {
                  const exists = prev.some((a) => a.id === acc.id);
                  return exists
                    ? prev.map((a) => (a.id === acc.id ? { ...a, ...acc } : a))
                    : [acc, ...prev];
                });
                setActiveAccountId(acc.id);
              }}
              onDeleteAccount={(accountId) => {
                setAccounts((prev) => prev.filter((a) => a.id !== accountId));
                if (activeAccountId === accountId) setActiveAccountId("");
                notify("已移除账号");
              }}
              onRefreshMsAccount={async (accountId) => {
                const target = accounts.find((a) => a.id === accountId);
                if (!target?.refreshToken) {
                  notify("该账号未保存刷新令牌，请重新登录");
                  return;
                }
                try {
                  const refreshed = await invokeRefreshMsAccount(target.refreshToken);
                  if (refreshed) {
                    setAccounts((prev) =>
                      prev.map((a) =>
                        a.id === accountId
                          ? {
                              ...a,
                              username: refreshed.username,
                              uuid: refreshed.uuid,
                              accessToken: refreshed.access_token,
                              refreshToken: refreshed.refresh_token ?? a.refreshToken,
                              expiresAtMs: refreshed.expires_at_ms ?? undefined,
                              skinDataUrl: refreshed.skin_url ?? a.skinDataUrl,
                            }
                          : a
                      )
                    );
                    notify(`已静默续期微软正版令牌：${refreshed.username}`);
                  }
                } catch (err) {
                  notify(String(err));
                }
              }}
              onAddOfflineAccount={(username) => {
                const acc: AccountItem = {
                  id: `acc-${Date.now()}`,
                  username,
                  uuid: "00000000-0000-3000-8000-000000000099",
                  type: "offline",
                  skinPrimary: "#d9ff00",
                  skinSecondary: "#3f4421",
                  skinEyes: "#ffffff",
                };
                setAccounts((prev) => [...prev, acc]);
                setActiveAccountId(acc.id);
                notify(`已创建并切换到离线账号：${username}`);
              }}
              onNotify={notify}
            />
          )}

          {activeTab === "console" && (
            <ConsoleView
              logs={logs}
              onImportLogText={(filename, text) => {
                const lines = text
                  .split(/\r?\n/)
                  .filter((l) => l.trim().length > 0)
                  .slice(-80);
                setLogs(
                  lines.map((line, i) => ({
                    id: `imp-${Date.now()}-${i}`,
                    time: nowTime(),
                    level: /ERROR|Exception|OutOfMemory|Caused by/i.test(line)
                      ? "ERROR"
                      : /WARN/i.test(line)
                      ? "WARN"
                      : "INFO",
                    thread: filename,
                    message: line,
                  }))
                );
                notify(`已导入 ${filename} (${lines.length} 行) 并完成智能诊断`);
              }}
              onClearLogs={() => setLogs([])}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              javas={javas}
              installingJavaId={installingJavaId}
              configDir={configDir}
              themeMode={themeMode}
              onChangeThemeMode={(m) => {
                setThemeMode(m);
                notify(
                  m === "system"
                    ? "已切换为跟随系统主题"
                    : m === "dark"
                    ? "已切换为深碳黑主题"
                    : "已切换为工业冷白主题"
                );
              }}
              uiLanguage={uiLanguage}
              onChangeUiLanguage={(lang) => {
                setUiLanguage(lang);
                notify(lang === "en-US" ? "Switched UI language to English" : "已切换界面语言为简体中文");
              }}
              gameLanguage={gameLanguage}
              onChangeGameLanguage={(lang) => {
                setGameLanguage(lang);
                notify(`默认游戏语言已设为：${lang === "auto" ? "跟随启动器语言" : lang}`);
              }}
              onRescanJavas={async () => {
                const list = await scanLocalJavaRuntimes();
                setJavas(list);
                notify(`扫描完成，共识别 ${list.filter((j) => j.installed).length} 个本机 Java`);
              }}
              onInstallJava={async (javaId) => {
                if (!isTauriRuntime()) {
                  notify("请在原生桌面窗口中执行 Java 自动下载安装");
                  return;
                }
                const major = Number(javaId.replace("java-", ""));
                if (![8, 17, 21].includes(major)) return;
                setInstallingJavaId(javaId);
                setDownloadDrawerOpen(true);
                notify(`正在从 Adoptium 拉取并解压 Java ${major}...`);
                try {
                  const installed = await invokeInstallJavaRuntime(major, mirror);
                  const list = await scanLocalJavaRuntimes();
                  setJavas(list);
                  if (installed) {
                    notify(`Java ${major} 已安装至 ${installed.path}`);
                  }
                } catch (err) {
                  appendLog("ERROR", "JavaInstaller", String(err));
                  notify(`Java ${major} 安装失败：${String(err)}`);
                } finally {
                  setInstallingJavaId(null);
                }
              }}
              mirror={mirror}
              onChangeMirror={(m) => {
                setMirror(m);
                notify(`已切换下载镜像为：${m}`);
              }}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <CommandDock
        selectedInstance={selectedInstance}
        instanceIndex={selectedIndex}
        mirror={mirror}
        launchState={launchState}
        onLaunchOrStop={() => handleLaunchOrStop()}
        downloads={downloads}
        drawerOpen={downloadDrawerOpen}
        onToggleDrawer={() => {
          if (installPipeline && !installPipeline.finished && !pipelineModalOpen) {
            setPipelineModalOpen(true);
          } else {
            setDownloadDrawerOpen((v) => !v);
          }
        }}
        onClearCompleted={() =>
          setDownloads((prev) => prev.filter((t) => t.status !== "completed"))
        }
        onOpenInstanceDetail={() => {
          if (!selectedInstance) return;
          setDetailInstanceId(selectedInstance.id);
          setActiveTab("instances");
        }}
      />

      <InstallPipelineModal
        pipeline={installPipeline}
        open={pipelineModalOpen}
        downloads={downloads}
        onMinimize={() => setPipelineModalOpen(false)}
        onClose={() => {
          setPipelineModalOpen(false);
          setInstallPipeline(null);
        }}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        instances={instances}
        theme={resolvedTheme}
        onToggleTheme={() =>
          setThemeMode((m) =>
            m === "system" ? (resolvedTheme === "dark" ? "light" : "dark") : m === "dark" ? "light" : "dark"
          )
        }
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== "instances") setDetailInstanceId(null);
        }}
        onLaunchInstance={(id) => handleLaunchOrStop(id)}
        onSearchModrinth={(q) => {
          setSearchQuery(q);
          setActiveTab("discover");
        }}
      />

      {modpackDragHover && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-6 pointer-events-none">
          <div className="w-full max-w-md border-2 border-dashed border-[var(--trace)] bg-[var(--bg-panel)] p-8 text-center space-y-2 shadow-2xl">
            <div className="font-mono-tech text-[10px] text-[var(--text-muted)] tracking-widest">
              DROP_TO_IMPORT // 整合包导入
            </div>
            <div className="text-lg font-extrabold text-[var(--text-primary)]">
              松开鼠标以导入整合包
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              支持 Modrinth .mrpack 与 CurseForge .zip 格式，将自动创建隔离实例并启动完整安装流程
            </div>
          </div>
        </div>
      )}

      <ToastBanner message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
