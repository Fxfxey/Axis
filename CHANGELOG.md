# Changelog

本文件记录 Axis 各版本的具体变更，与 GitHub Releases 保持同步。

---

## Axis 0.5.0-beta.1

发布日期 / Published: 2026-12-10

### 中文

#### 新增
- 支持全局拖动导入 Modrinth `.mrpack` 整合包（以及「实例库 → 导入整合包」文件选择入口）：自动解析 `modrinth.index.json`、过滤仅服务端文件、防护 Zip Slip 路径穿越、释放 `overrides/` 与 `client-overrides/`、自动安装原版与加载器并并发下载校验全部模组与资源文件。
- 支持识别 CurseForge `.zip` 整合包（`manifest.json`）并释放覆写配置与安装对应加载器。
- 整合包导入全流程接入独立安装进度面板，一次性按顺序列出全部 7 步进度。

### English

#### Added
- Added global drag-and-drop and file-picker import for Modrinth `.mrpack` modpacks: parses `modrinth.index.json`, skips server-only files, guards against Zip Slip traversal, extracts `overrides/` and `client-overrides/`, installs the base Minecraft version and mod loader, and concurrently downloads and SHA1-verifies all modpack files.
- Added CurseForge `.zip` (`manifest.json`) modpack detection, override extraction, and loader installation.
- Integrated full 7-step modpack import progress into the dedicated Instance Install Pipeline modal.

---

## Axis 0.4.7

发布日期 / Published: 2026-12-10

### 中文

#### 新增
- 新增独立「实例安装进度面板」，创建新实例时一次性有序展示全部安装步骤（版本元数据、核心 JAR、依赖库、游戏资产、加载器）与总进度，并支持最小化至后台继续运行。
- 系统设置新增「外观与语言」及「游戏语言」配置：支持主题**跟随系统深浅色自动切换**（跟随系统 / 深碳黑 / 工业冷白）、启动器界面语言切换（简体中文 / English），以及实例首次启动时的默认游戏语言自动写入（`options.txt`，不覆盖已有实例设置）。

#### 变更
- 将下载进行中的斜条纹进度条更换为纯色工业进度条，提升浅/深双模视觉观感。
- Windows 启动游戏优先调用同目录 `java.exe` 并附带 `CREATE_NO_WINDOW` 标志，确保无黑框且完整捕获 JVM 启动异常日志。

#### 修复
- 修复新建实例挂载外部 `.minecraft` 根目录时被误判为已导入版本目录、导致类路径为空并秒退（`exit_code=1`）的问题。
- 移除硬编码的 `--enable-native-access=ALL-UNNAMED` 启动参数，避免在旧版本 Java 环境下直接退出。

### English

#### Added
- Added a dedicated Instance Install Pipeline modal that displays all ordered installation stages (metadata, client JAR, libraries, assets, loader) and overall progress upfront, with background minimization support.
- Added Appearance & Language settings: automatic OS light/dark theme switching (`System` / `Dark Carbon` / `Light Paper`), launcher UI language switching (`简体中文` / `English`), and default game language written to `options.txt` on an instance's first launch without overwriting existing worlds/instances.

#### Changed
- Replaced striped download progress bars with a clean solid industrial progress bar across light and dark themes.
- Prefer sibling `java.exe` with `CREATE_NO_WINDOW` on Windows to capture JVM startup errors into Axis logs without spawning a console window.

#### Fixed
- Fixed newly created instances mounted to an external `.minecraft` root directory being misclassified as imported version folders and exiting immediately with `exit_code=1`.
- Removed the hardcoded `--enable-native-access=ALL-UNNAMED` JVM flag to prevent startup failures on older Java runtimes.

---

## Axis 0.4.6

发布日期 / Published: 2026-12-10

### 中文

#### 新增
- 实例详情页新增轻量「实例概览」默认标签页，打开大型整合包时不再触发阻塞式磁盘扫描。
- Mod 槽位列表新增关键词实时筛选与分批加载功能，提升数百个模组场景下的滚动与交互流畅度。

#### 变更
- 将本地 Mod 与存档扫描改为 Rust 异步后台线程执行，并增加基于文件大小与修改时间的内存缓存，重复进入模组列表毫秒级命中。
- 移除顶部导航栏项前的数字编号前缀；底部控制栏左侧由编号方框改为显示当前实例的像素图标。

#### 修复
- 修复浅色模式下实例 Mod 启停开关对比度过低、难以分辨状态的问题。

### English

#### Added
- Added a lightweight Instance Overview tab as the default view when opening an instance, avoiding immediate disk scans on large modpacks.
- Added instant keyword search and incremental rendering to the Mods tab for smooth browsing with 300+ mods.

#### Changed
- Moved local Mod and Save scanning to async Rust background threads with an in-memory file size + mtime cache.
- Removed numeric prefixes from the top navigation bar and replaced the bottom dock `U-01` badge with the active instance icon.

#### Fixed
- Fixed low contrast on Mod toggle switches in light mode.

---

## Axis 0.4.5

发布日期 / Published: 2026-12-10

### 中文

#### 新增
- 为加载器 Maven 坐标、本地 Mod 元信息解析、镜像重写、实例路径校验与日志脱敏补齐 Rust 单元测试。
- 新增公开仓库治理文件（Issue 表单模板、`SECURITY.md`、`CHANGELOG.md`）与 GitHub Actions CI 工作流。

#### 变更
- 统一 Rust 后端所有模块复用全局 HTTP 连接池（移除局部重复构建客户端）。
- 全站浅色模式非填充边框与文字统一改用高对比度墨线（`--trace`），并移除剩余的 `backdrop-blur` 与单选圆点样式。
- 将「联机隧道」页面在真实 P2P 后端就绪前调整为规划中状态，移除模拟房间号与延迟展示；崩溃诊断卡片改为符合主题规范的强调色样式。

#### 修复
- 修复 Windows 打开外部链接存在命令注入风险的问题，改用 `Url` 校验与 `rundll32` 安全拉起浏览器。
- 修复实例目录解析、Mod 下载文件名及 Forge/NeoForge 安装器解包过程中的路径穿越（Zip Slip）隐患。
- 修复游戏进程实时日志可能透出 `accessToken` 及 OAuth2 报错直接返回原始响应体的问题。

### English

#### Added
- Added Rust unit tests for Maven coordinate resolution, Mod metadata parsing, mirror rewriting, instance path sanitization, and log redaction.
- Added repository governance files (Issue templates, `SECURITY.md`, `CHANGELOG.md`) and a GitHub Actions CI workflow.

#### Changed
- Unified all Rust backend modules to share a single global HTTP connection pool.
- Replaced light-mode yellow borders/text with high-contrast `--trace` ink across all views, and removed remaining `backdrop-blur` and rounded radio dots.
- Replaced mock room codes and fake latency in the Multiplayer view with an honest planned-status notice, and aligned crash diagnostic banners with theme rules.

#### Fixed
- Fixed potential Windows shell command injection when opening external URLs by validating with `Url` and launching via `rundll32`.
- Fixed path traversal and Zip Slip risks in instance directory resolution, Mod downloads, and Forge/NeoForge installer extraction.
- Redacted active `accessToken` values from emitted game logs and sanitized OAuth2 error messages.

---

## Axis 0.4.0

发布日期 / Published: 2026-12-10

### 中文

#### 新增
- 支持微软 OAuth2 设备码自动轮询、令牌换取与启动前静默续期，并在获取设备码后自动拉起系统默认浏览器。
- 支持 Authlib-Injector / LittleSkin 外置登录，自动下载认证组件并同步角色皮肤、臂型与披风。
- 在皮肤选择器「已保存皮肤」中自动保留账号原装皮肤卡片，支持随时一键切回。
- 支持 Java 8 / 17 / 21 一键从 Adoptium / 国内镜像下载并解压至 `.lumina/runtimes/`。
- 新增本地配置持久化（`.lumina/config/*.json`），支持首次启动自动从旧存储迁移。
- 内嵌 HarmonyOS Sans 与 Noto Sans 字体，并在设置页及文档中附带完整版权声明。

#### 变更
- 更新深色与浅色双主题样式，浅色模式下顶部与底部栏同步适配浅色界面并柔化弹窗边框。
- 调整 3D 皮肤展示区尺寸与交互，锁定垂直俯仰角（仅支持左右旋转）并添加脚底地面阴影。
- 优化下载核心与界面渲染性能：复用全局 HTTP 连接池、对下载与日志事件进行 100-120ms 节流批处理、配置写盘防抖，并限制 WebGL 像素比与后台自动暂停。

#### 修复
- 修复微软正版登录报 `AADSTS700016` 及点击「前往验证页面」在桌面窗口无响应的问题。
- 修复批次下载依赖库时单个文件完成即提前将整批任务标记为已完成的问题。

### English

#### Added
- Added Microsoft OAuth2 device-code polling, token exchange, silent refresh before launch, and automatic browser launch for verification.
- Added Authlib-Injector / LittleSkin external login with automatic injector download and skin, arm variant, and cape fetching.
- Added automatic preservation of the account's original skin in the Saved Skins tab for one-click restoration.
- Added one-click Java 8 / 17 / 21 download and extraction to `.lumina/runtimes/`.
- Added local JSON config persistence under `.lumina/config/*.json` with automatic migration on startup.
- Bundled HarmonyOS Sans and Noto Sans fonts with full license attributions.

#### Changed
- Updated light and dark themes so top/bottom bars follow the active theme with softer light-mode borders.
- Enlarged the 3D skin stage, locked vertical pitch to horizontal-only rotation, and added a grounded contact shadow.
- Improved download and UI performance with a shared HTTP client pool, 100-120ms event throttling/batching, debounced config writes, and WebGL pixel ratio capping / background pause.

#### Fixed
- Fixed Microsoft OAuth2 `AADSTS700016` client error and unresponsive verification links in WebView2.
- Fixed batch library downloads prematurely marking the entire batch as completed when an individual file finished.

---

## Axis 0.3.0

发布日期 / Published: 2026-12-08

### 中文

#### 新增
- 支持 Fabric、Quilt、NeoForge、Forge (1.20.1+) 加载器版本拉取与纯 Rust 无头真实安装。
- 启动器核心支持 `inheritsFrom` 继承链与现代模块 JVM 参数解析。
- 支持隔离实例与外部 `.minecraft` 目录的本地 Mod 扫描解析、物理重命名启停、拖放安装、删除及基于 SHA1 的 Modrinth 更新检测与替换。
- 支持世界存档扫描与一键 `.zip` 归档备份。
- 开启 Tauri Asset 协议，支持本地截图原图画廊与灯箱预览。

### English

#### Added
- Added version lookup and headless Rust installation for Fabric, Quilt, NeoForge, and Forge (1.20.1+).
- Added `inheritsFrom` inheritance chain and modern JVM module argument resolution in the launcher core.
- Added local Mod scanning, metadata parsing, physical rename toggling, drag-and-drop install, deletion, and SHA1-based Modrinth update checks.
- Added world save scanning and one-click `.zip` archiving.
- Enabled Tauri Asset protocol for native local screenshot rendering and lightbox preview.

---

## Axis 0.2.0

发布日期 / Published: 2026-12-08

### 中文

#### 新增
- 初始版本发布：支持全量 Minecraft 版本拉取与 BMCLAPI/官方源回退、实例管理、Modrinth 资源搜索、WebGL 3D 皮肤预览与基础崩溃日志诊断。

### English

#### Added
- Initial release with Minecraft version manifest fetching, BMCLAPI/Official fallback, instance management, Modrinth search, WebGL 3D skin preview, and crash log diagnostics.
