<div align="center">

# AXIS

**先锋工业战术控制台风格的跨平台 Minecraft 启动器**

基于 **Tauri 2.0 (Rust) + React 19 + TypeScript + Tailwind CSS v4** 构建

[![Release](https://img.shields.io/github/v/release/Fxfxey/Axis?style=flat-square&color=d9ff00&labelColor=161616)](https://github.com/Fxfxey/Axis/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-161616?style=flat-square&labelColor=2a2e36)](./LICENSE)
[![Tauri](https://img.shields.io/badge/Tauri-2.0-24C8D8?style=flat-square&labelColor=161616)](https://tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Native%20Core-DEA584?style=flat-square&labelColor=161616)](https://www.rust-lang.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&labelColor=161616)](https://github.com/Fxfxey/Axis/releases)

[下载最新版本](https://github.com/Fxfxey/Axis/releases/latest) · [功能路线图](./ROADMAP.md) · [开发规范](./AGENTS.md) · [UI 设计规范](./docs/ENDFIELD_UI_SPEC.md) · [字体与开源声明](./THIRD_PARTY_LICENSES.md)

</div>

---

## 核心特性

### 1. 工业双模控制台 UI & 内嵌字体
- **双模独立色板**：默认 **深碳黑** 与 **工业冷白纸面** 双模并重，采用零圆角、1px 细线分区、切角可点击按钮、三色识别条与 45° 斜线纹空状态。
- **标尺导航 + 战术底栏**：取消传统侧边栏，采用顶部编号标尺导航 + 底部常驻启动与传输队列控制栏；全域支持 `Ctrl+K` / `Cmd+K` 战术命令面板。
- **内嵌高质量字体**：内置 **HarmonyOS Sans（华为鸿蒙黑体）** 与 **Noto Sans**，数字统一开启等宽对齐（`tabular-nums`），支持系统 `prefers-reduced-motion`。

### 2. 全量版本 & 四大现代 Mod 加载器真安装
- **全量版本多源回退**：实时拉取 **929+ 个 Minecraft 版本**（自动分类为正式版 / 快照版 / 愚人节版 / 远古版），BMCLAPI 镜像加速并在异常时自动回退 Mojang 官方源。
- **纯 Rust 无头加载器安装（1.20.1+）**：
  - **Fabric / Quilt**：自动拉取 Meta Profile JSON 并并发下载全部 Maven 依赖至 `.lumina/libraries`。
  - **NeoForge / Forge**：自动拉取官方 Installer JAR、解包 `install_profile.json` 并通过本机 Java 无头执行补丁处理器（支持产物 SHA1 跳过加速）。
- **多目录模式**：支持 `.lumina/instances` 独立隔离实例，也支持直接扫描并挂载外部 `.minecraft`（兼容 HMCL / PCL `patches[]` 与标准 `inheritsFrom` 继承链）。

### 3. 本地磁盘全量真管理（隔离实例 & 外部 `.minecraft` 通用）
| 模块 | 能力说明 |
| --- | --- |
| **Mod 槽位管理** | 扫描 `mods/*.jar` 与 `*.jar.disabled`，解析 `fabric.mod.json` / `quilt.mod.json` / `mods.toml` / `neoforge.mods.toml` 元信息；物理拨杆真实重命名启停；支持拖放 `.jar` 安装与物理删除 |
| **Mod 哈希一键更新** | 计算本地 `.jar` SHA1 并批量调用 Modrinth `version_files/update` 接口，支持单条/一键下载校验并替换旧文件（保留原启停状态） |
| **世界存档备份** | 扫描 `saves/` 世界列表（体积、修改时间、`icon.png` 缩略图），一键递归压缩归档至 `backups/<world>-YYYYMMDD-HHMMSS.zip` |
| **高清原图画廊** | 基于 Tauri Asset 协议真实渲染隔离与外部实例的 `screenshots/*.png` 高清原图，支持大图灯箱与一键定位目录 |

### 4. 账号认证闭环 & WebGL 3D 皮肤工作室
- **微软正版 OAuth2**：支持设备码自动复制、自动拉起系统默认浏览器与后台轮询授权，自动完成 `XBL → XSTS → Minecraft Token` 换取与启动前静默续期。
- **外置登录（LittleSkin / Authlib-Injector）**：内置 Yggdrasil 登录与 ALI 自动发现，自动拉取 `authlib-injector.jar`；登录后自动同步角色真实 3D 皮肤、粗/细臂型与披风。
- **3D 皮肤与盔甲试穿**：基于 `skinview3d` 渲染（水平视角锁定 + 脚底接触阴影 + WebGL 像素比优化与后台自动暂停），支持原装皮肤自动保留与一键切回、拖放 `.png` 上传、披风穿戴与官方盔甲纹饰试穿。

### 5. Java 自动管理、配置落盘 & 高性能 Rust 核心
- **Java 8 / 17 / 21 一键安装**：自动探测本机 Java 运行时，缺失环境支持一键从 Adoptium / 国内镜像拉取并解压至 `.lumina/runtimes/`。
- **本地配置原子落盘**：设置、实例与账号通过 `.tmp` + `rename` 原子持久化至 `.lumina/config/*.json`。
- **高性能传输与崩溃诊断**：全局复用 HTTP 连接池、120ms IPC 节流 + 批次原子计数聚合下载队列；内置 `latest.log` / `crash-report.txt` 拖入诊断（OOM、Java 版本不匹配、Mixin 冲突、缺失前置与显卡驱动问题）。

---

## 下载与安装

前往 **[GitHub Releases](https://github.com/Fxfxey/Axis/releases/latest)** 下载最新 Windows x64 安装包：

- `Axis_*_x64-setup.exe`：NSIS 安装程序（推荐）
- `Axis_*_x64_en-US.msi`：Windows MSI 安装包

---

## 本地开发与构建

### 环境要求
- **Node.js** 20+ 与 npm
- **Rust**（通过 [rustup.rs](https://rustup.rs/) 安装，Windows 需勾选 MSVC C++ 生成工具）
- 推荐安装 Rust 检查组件：`rustup component add clippy rustfmt`

### 常用命令

```powershell
# 1. 安装前端依赖
npm install

# 2. 仅预览前端界面（浏览器访问 http://localhost:1420）
npm run dev

# 3. 启动完整 Tauri 原生桌面开发窗口
npm run tauri dev

# 4. 代码校验（前端构建 + Rust 编译检查）
npm run build
cd src-tauri; cargo check

# 5. 打包发布版（输出 NSIS .exe 与 MSI .msi）
npm run tauri build
```

---

## 目录结构

```text
lumina-launcher/
├── docs/
│   └── ENDFIELD_UI_SPEC.md   # Axis UI 设计规范（基于 endfield-ui-skill）
├── public/
│   ├── fonts/                # 内嵌 HarmonyOS Sans / Noto Sans (.woff2)
│   └── mc-assets/            # 官方默认皮肤与像素物品纹理
├── src/
│   ├── components/           # TopRulerBar, CommandDock, HomeView, InstancesView,
│   │                         # CreateInstancePanel, DiscoverView, SkinStudioView,
│   │                         # SkinViewer3D, CommandPalette, ExtrasViews
│   ├── services/             # launcherApi.ts, crashAnalyzer.ts, armorRenderer.ts
│   └── data/                 # mockData.ts（领域类型定义）
├── src-tauri/
│   ├── icons/                # 应用图标资源
│   └── src/                  # lib.rs, models.rs, mirrors.rs, downloader.rs,
│                             # install.rs, loaders.rs, launcher.rs, auth.rs,
│                             # java.rs, mods.rs, saves.rs, store.rs, config.rs, fs_ops.rs
├── AGENTS.md                 # 项目工程与 UI 开发总规范
├── ROADMAP.md                # 版本迭代路线图（v0.3 / v0.4 已完成，规划 v0.5）
├── THIRD_PARTY_LICENSES.md   # 内嵌字体版权与 SIL OFL 1.1 许可全文
└── THIRD_PARTY_NOTICES.md    # 第三方开源依赖声明
```

---

## 开源协议与字体版权声明

- **项目协议**：本项目以 **[MIT License](./LICENSE)** 开源，第三方依赖清单见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- **内嵌字体声明**（完整文本见 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)）：
  - **HarmonyOS Sans（华为鸿蒙黑体）**：`Copyright © Huawei Device Co., Ltd. All rights reserved.` 依据《HarmonyOS Sans 字体使用许可协议》免费嵌入与分发，不得单独售卖字体文件。
  - **Noto Sans（思源黑体 / Google Noto Fonts）**：`Copyright © Google LLC`，依据 **SIL Open Font License 1.1 (OFL-1.1)** 许可使用与分发。
- **社区致谢**：感谢 `Tauri`、`skinview3d`、`Three.js`、`Modrinth API`、`BMCLAPI`、`endfield-ui-skill`，以及在协议与交互设计上提供灵感的社区启动器项目（`Prism Launcher`、`Modrinth App`、`Axolotl Launcher`、`HMCL`）。

## 免责声明

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**
>
> 本项目为社区独立开发的第三方启动器，与 Mojang AB 或 Microsoft 无任何官方关联；Minecraft 名称、品牌及游戏资源版权均归 Mojang AB / Microsoft 所有。
