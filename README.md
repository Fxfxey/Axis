# Axis

**Axis** 是一款基于 **Tauri 2.0 (Rust) + React + TypeScript + Tailwind CSS v4** 构建的跨平台、先锋工业战术控制台风格 Minecraft 启动器。

## 核心特性

- **先锋工业双模 UI（深碳黑 / 工业冷灰白 + 警戒荧光黄 `#D9FF00`）**
  - 彻底取消传统左侧大菜单栏，采用 **顶部工业标尺导航** + **底部常驻战术指挥底栏**（任意页面一键启动与下载遥测）。
  - 全域支持 `Ctrl+K` / `Cmd+K` **战术命令面板**，键盘极速启动实例、直搜 Modrinth 或切换主题。
- **全量版本与多源自动回退**
  - 支持拉取全部 **929+ 个 Minecraft 版本**（自动分类为正式版 / 快照版 / 愚人节版 / 远古版），BMCLAPI 超时自动回退 Mojang 官方源。
  - 新建实例支持自定义图标、自动命名、隔离目录 / 外部 `.minecraft` 挂载，以及 10 种加载器智能兼容矩阵（含 Fabric / Quilt 真实版本拉取）。
- **Modrinth × CurseForge 一站式资源中心**
  - 实时接入 Modrinth v2 搜索与版本/依赖 API，右侧滑出式版本检查器支持按目标实例筛选并一键装载。
- **WebGL 3D 皮肤与披风工作室（`skinview3d`）**
  - 360° 拖拽交互预览、静立/行走/奔跑动画、粗/细臂型切换、8 款实时 3D 披风穿戴、拖放 `.png` 上传、按正版玩家 ID 查找皮肤以及盔甲与纹饰试穿。
- **智能崩溃日志诊断 & Rust 原生核心**
  - 支持拖入真实 `latest.log` / `crash-report.txt` 自动识别 OOM、Java 版本不匹配、Mixin 冲突、缺失前置与 OpenGL 驱动问题。
  - `src-tauri/src/` 内置完整的 Rust 后端模块：`mirrors.rs`、`java.rs`、`downloader.rs`、`install.rs`、`launcher.rs`、`auth.rs`、`store.rs`。

## 快速开始

### 1. 仅预览前端交互（无需 Rust）
```powershell
npm install
npm run dev
```
在浏览器访问 `http://localhost:1420`。

### 2. 以原生 Tauri 桌面应用运行与打包
先安装 [Rustup](https://rustup.rs/)（Windows 需勾选 MSVC C++ 生成工具），重启终端后运行：
```powershell
# 开发模式拉起原生无边框窗口
npm run tauri dev

# 打包为 Windows .exe / .msi 或 macOS / Linux 安装包
npm run tauri build
```

## 目录结构

```text
lumina-launcher/
├── src/
│   ├── components/       # TopRulerBar, CommandDock, HomeView, InstancesView, CreateInstancePanel, DiscoverView, SkinStudioView, SkinViewer3D, CommandPalette, ExtrasViews
│   ├── services/         # launcherApi.ts (Tauri/Browser 双模式 + Modrinth/Mojang/BMCLAPI), crashAnalyzer.ts, armorRenderer.ts
│   └── data/             # mockData.ts
└── src-tauri/
    ├── icons/            # 32x32.png, 128x128.png, 128x128@2x.png, icon.ico
    └── src/              # lib.rs, models.rs, mirrors.rs, java.rs, downloader.rs, install.rs, launcher.rs, auth.rs, store.rs, fs_ops.rs
```

## 开源致谢与协议

- 本项目基于 **[MIT License](./LICENSE)** 开源，所依赖的第三方开源库列表见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，内嵌字体版权与许可文本见 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)。
- **内嵌字体声明**：
  - **HarmonyOS Sans（华为鸿蒙黑体）**：Copyright © Huawei Device Co., Ltd. All rights reserved. 依据《HarmonyOS Sans 字体使用许可协议》免费嵌入与分发，不得单独售卖字体文件。
  - **Noto Sans（思源黑体 / Google Noto Fonts）**：Copyright © Google LLC，依据 **SIL Open Font License 1.1 (OFL-1.1)** 许可使用。
- 特别致谢 `Tauri`、`skinview3d`、`Three.js`、`Modrinth API`、`BMCLAPI`、`endfield-ui-skill`，以及在交互与生态体验上给予灵感的优秀社区项目（`Prism Launcher`、`Modrinth App`、`Axolotl Launcher`、`HMCL`）。

## 免责声明

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**
>
> 本项目为社区独立开发的第三方启动器，与 Mojang AB 或 Microsoft 无任何官方关联；Minecraft 名称、品牌及游戏资源版权均归 Mojang AB / Microsoft 所有。

