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
  ImportedDotMcVersion,
  invokeBackupInstanceSave,
  invokeCheckModUpdates,
  invokeDeleteInstanceFolder,
  invokeDeleteInstanceMod,
  invokeInstallLocalModBytes,
  invokeInstallModLoader,
  invokeNativeDownloadMod,
  invokeNativeLaunch,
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
  const [theme, setTheme] = useState<"dark" | "light">(() =>
    loadPersistedState("v3:theme", "dark")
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
  const [commandOpen, setCommandOpen] = useState(false);

  const [javas, setJavas] = useState<JavaRuntime[]>([]);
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

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
    savePersistedState("v3:theme", theme);
  }, [theme]);

  useEffect(() => {
    savePersistedState("v3:instances", instances);
  }, [instances]);

  useEffect(() => {
    savePersistedState("v3:selectedInstanceId", selectedInstanceId);
  }, [selectedInstanceId]);

  useEffect(() => {
    savePersistedState("v3:accounts", accounts);
  }, [accounts]);

  useEffect(() => {
    savePersistedState("v3:activeAccountId", activeAccountId);
  }, [activeAccountId]);

  useEffect(() => {
    savePersistedState("v3:mirror", mirror);
  }, [mirror]);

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

  // Subscribe to real Rust backend events
  useEffect(() => {
    let cleanup = () => {};
    subscribeNativeEvents({
      onDownloadProgress: (ev) => {
        setDownloads((prev) => {
          const exists = prev.some((t) => t.id === ev.task_id);
          const nextTask: DownloadTask = {
            id: ev.task_id,
            title: ev.title,
            subtitle: ev.status === "completed" ? "校验通过" : "正在下载与校验...",
            progress: ev.progress,
            speed: `${ev.speed_mbps.toFixed(1)} MB/s`,
            mirror,
            status: ev.status === "completed" ? "completed" : "downloading",
          };
          return exists
            ? prev.map((t) => (t.id === ev.task_id ? nextTask : t))
            : [nextTask, ...prev];
        });
      },
      onGameLog: (ev) => {
        const lvl = ev.level === "ERROR" || ev.level === "WARN" ? ev.level : "INFO";
        appendLog(lvl, ev.thread, ev.message);
      },
      onGameExited: (ev) => {
        setLaunchState({ status: "idle", stageText: "", progress: 0 });
        appendLog(
          ev.exit_code === 0 ? "INFO" : "WARN",
          "Lumina/Proc",
          `游戏进程已退出 (exit_code=${ev.exit_code})`
        );
        if (ev.exit_code !== 0) {
          notify(`游戏退出 (代码 ${ev.exit_code})，可前往「06 日志」查看详情`);
        }
      },
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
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
      invokeStopInstance(target.id).catch(() => {});
      setLaunchState({ status: "idle", stageText: "", progress: 0 });
      appendLog("INFO", "Lumina/Proc", `已终止实例 [${target.name}] 的游戏进程。`);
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

    setLaunchState({ status: "preparing", stageText: "校验与补全资源", progress: 45 });
    setDownloadDrawerOpen(true);
    appendLog("INFO", "Lumina/Deploy", `开始准备启动 [${target.name}] (MC ${target.mcVersion})...`);

    invokeNativeLaunch({
      instance_id: target.id,
      mc_version: target.mcVersion,
      loader: target.loader,
      loader_version: target.loaderVersion !== "-" ? target.loaderVersion : undefined,
      java_path: matchedJava,
      memory_mb: target.memoryMb,
      username: playerName,
      uuid: playerUuid,
      access_token: "offline",
      auth_type: activeAccount?.type ?? "offline",
      authlib_server: activeAccount?.serverName,
      external_dir_path: target.externalDirPath,
      mirror,
    })
      .then((pid) => {
        setLaunchState({ status: "running", stageText: "运行中", progress: 100 });
        appendLog("INFO", "Lumina/Rust", `Java 进程已拉起 (PID=${pid ?? "?"})`);
        notify(`「${target.name}」已启动`);
      })
      .catch((err) => {
        setLaunchState({ status: "idle", stageText: "", progress: 0 });
        appendLog("ERROR", "Lumina/Rust", String(err));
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
      setDownloadDrawerOpen(true);
      const bestJava = javas.find((j) => j.installed)?.path;
      invokeInstallModLoader({
        mcVersion,
        loader,
        loaderVersion: loader === "Vanilla" ? undefined : loaderVersion,
        mirror,
        javaPath: bestJava,
      })
        .then((res) => {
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
          appendLog("ERROR", "Installer", String(err));
          notify(`核心/加载器安装提示：${String(err)}`);
        });
    }
    notify(`已创建实例「${name}」，正在部署 ${mcVersion} (${loader})`);
  };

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
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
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
                if (deleteFiles) {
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
              onSelectAccount={(id) => {
                setActiveAccountId(id);
                notify("已切换当前游戏账号");
              }}
              onUpdateAccountSkin={(accountId, patch) => {
                setAccounts((prev) =>
                  prev.map((a) => (a.id === accountId ? { ...a, ...patch } : a))
                );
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
              onRescanJavas={async () => {
                const list = await scanLocalJavaRuntimes();
                setJavas(list);
                notify(`扫描完成，共识别 ${list.filter((j) => j.installed).length} 个本机 Java`);
              }}
              onInstallJava={() => {
                notify("请安装 Adoptium Temurin 或点击上方「重新扫描」识别本机 Java");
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
        onToggleDrawer={() => setDownloadDrawerOpen((v) => !v)}
        onClearCompleted={() =>
          setDownloads((prev) => prev.filter((t) => t.status !== "completed"))
        }
        onOpenInstanceDetail={() => {
          if (!selectedInstance) return;
          setDetailInstanceId(selectedInstance.id);
          setActiveTab("instances");
        }}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        instances={instances}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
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

      <ToastBanner message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
