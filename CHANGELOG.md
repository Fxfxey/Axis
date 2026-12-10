# Changelog

本文件记录 Axis 各版本的具体变更，与 GitHub Releases 保持同步。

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
