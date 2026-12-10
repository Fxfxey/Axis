# Axis 项目开发规范

本文档为 **Axis**（Tauri 2.0 + Rust + React + TypeScript + Tailwind CSS v4）的唯一工程与 UI 开发总规范，所有开发、重构、修复与发版均须遵守。

---

## 1. UI 与主题规范

UI 设计严格遵循 **[docs/ENDFIELD_UI_SPEC.md](./docs/ENDFIELD_UI_SPEC.md)**（基于 `hhikr/endfield-ui-skill`）：

- **默认主题与双模对比度**：默认 **深碳黑**（`#141518` 画布 / `#1C1E22` 面板 / `#EDEDED` 文字 / `#D9FF00` 强调色），与 **工业冷白纸面**（`#F4F4F2` / `#FFFFFF` / `#161616` / `#FFFA00`）独立成套、双模并重；浅色主题下严禁使用黄字或黄线，当前指示线统一使用 `var(--trace)`（浅色 `#161616` / 深色 `#D9FF00`）。
- **双模跟随命令栏**：顶部标尺导航（`TopRulerBar`）与底部战术指挥底栏（`CommandDock`）跟随当前深/浅主题切换（深碳黑 `#1C1E22` / 浅色纯白 `#FFFFFF`），浅色模式外框使用柔和灰线（`rgba(22, 22, 22, 0.22)`），避免生硬纯黑外框。
- **形状与色彩语义**：
  - 全局 `border-radius: 0`，切角（`.chamfer-sm` / `.chamfer`）仅给可点击按钮，展示容器保持直角并用 `1px` 细线分区。
  - **红色仅用于删除、终止进程与关闭窗口**；警告、待更新、处理中统一使用强调色与墨线。
  - 三色条（`.ef-tricolor-strip`）仅允许出现在**顶部命令栏下方**与**实例详情横幅底部**两处。
  - 空状态与禁用态使用 45° 斜线纹（`.ef-hatch`）。
- **文案与真实数据**：英文眉标为业务的直译（大写拉宽，带 `//` 前缀），中文标题粗体直白；所有编号、版本号、计数、进度与网速必须来自真实数据，严禁编造假技术文案或假坐标。
- **字体系统**：全局使用内嵌 `HarmonyOS Sans` + `HarmonyOS Sans SC` + `Noto Sans`（数字开启 `tabular-nums`）；遵守系统 `prefers-reduced-motion`。

---

## 2. Rust 后端与前端架构及性能红线

- **严格前后端分层**：所有本地文件 IO、Minecraft/加载器/Java 下载、哈希校验、账号认证（微软 OAuth2 / Yggdrasil）、存档压缩与子进程管理均由 Rust（`src-tauri/src/`）负责；前端仅负责视图、交互状态与 Tauri IPC 调用（浏览器预览模式保留安全降级）。
- **HTTP 连接池**：Rust 网络请求必须复用全局 `LazyLock<reqwest::Client>` 连接池，禁止在循环或单文件下载中反复 `Client::builder().build()`。
- **IPC 节流与前端批处理**：
  - Rust 侧下载进度、批次进度与高频事件发送间隔必须 `>= 100ms`（默认 `120ms`）；批次下载（依赖库/资产）必须使用原子计数聚合进度，仅在整批全部完成后才发送 `"completed"`。
  - 前端订阅的 `download-progress` 与 `game-log` 事件必须经 `>= 100ms` 缓冲批处理后再触发 React 状态更新。
- **配置落盘防抖与原子写入**：前端向 `.lumina/config/*.json` 持久化状态必须防抖 `>= 300ms`；Rust 写盘采用 `.tmp` 临时文件 + `rename` 原子替换。
- **渲染性能红线**：
  - 严禁在高频更新区域或面板容器上使用 `backdrop-filter: blur(...)`。
  - `SkinViewer3D` 等 WebGL 组件必须使用 `React.memo`、限制 `pixelRatio <= 1.5`，并在页面不可见（`document.hidden`）时暂停渲染。
- **可读中文报错与日志**：Rust 返回给前端的所有 `Err(String)` 必须为清晰、可定位原因的中文提示，关键异常同步记录至应用实时日志。

---

## 3. 开源协议与版权合规红线

- **保持 MIT 协议**：本项目以 **[MIT License](./LICENSE)** 开源。可参考社区开源启动器（如 Prism、HMCL、Axolotl 等）的公开协议、API 端点与设计思路，但**必须用干净独立的代码重实现，严禁直接照搬 GPL-3.0 源码文件**。
- **字体版权标注**：任何构建与分发版本必须完整保留 **[THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)**、[README.md](./README.md) 及软件「07 设置」页中的字体声明（`HarmonyOS Sans` 华为版权声明与许可条款、`Noto Sans` SIL OFL 1.1 原文）；不得单独售卖字体文件，严禁引入任何游戏官方版权素材（立绘、图标、专有字形等）。
- **免责声明**：保留 `README.md` 中的 Minecraft / Mojang 非官方免责声明。

---

## 4. Git 工作流、版本号与发版流程

- **提交规范**：直接在 `main` 主干推进，提交信息严格遵循 **Conventional Commits**（`feat:`、`fix:`、`perf:`、`refactor:`、`docs:`、`chore:`）。
- **版本号三处同步**：每次升版必须同步修改以下位置，禁止出现版本不一致：
  1. `package.json`（`"version"`）
  2. `src-tauri/Cargo.toml`（`version`）
  3. `src-tauri/tauri.conf.json`（`"version"`）
  4. 同步更新 `TopRulerBar.tsx` 版本号显示与 `ROADMAP.md` 里程碑勾选状态。
- **发版门禁**：发布 GitHub Release 前，必须先本地执行 `npm run tauri build` 出包并由人工完成核心功能复测；复测通过后再创建带注释标签 `vX.Y.Z` 推送至 `origin`，并发布 GitHub Release 上传 NSIS（`*-setup.exe`）与 MSI（`*.msi`）双安装包。

---

## 5. 自动化验证门禁

- **日常开发**：
  - 修改 Rust 后端后必须通过 `cargo check`（在 `src-tauri/` 目录）。
  - 修改前端 TypeScript / React / CSS 后必须通过 `npm run build`（`tsc -b && vite build`）。
- **发版前强化检查**：
  - 发版前在 `src-tauri/` 加跑 `cargo clippy -- -D warnings` 清理静态警告。
  - 核心解析与工具逻辑（如 Maven 坐标转换、Mod 元信息解析、版本分类等）逐步补齐 `cargo test` 单元测试。
