# Axis

[![Release](https://img.shields.io/github/v/release/Fxfxey/Axis?style=flat-square&color=d9ff00&labelColor=161616)](https://github.com/Fxfxey/Axis/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-161616?style=flat-square&labelColor=2a2e36)](./LICENSE)

**Axis** 是一款免费、开源的 Minecraft Java 版第三方桌面启动器，专注于提供简洁、轻量的实例管理、加载器安装、资源检索与账号管理体验。

（注：本项目为独立开发的第三方客户端，仅调用公开 API，与 Mojang AB、Microsoft 或 Modrinth 无任何官方关联。）

## 主要功能

- **实例与加载器管理**：支持独立隔离实例与外部 `.minecraft` 目录挂载；支持原版、Fabric、Quilt、NeoForge、Forge 等主流版本与加载器安装，并支持 BMCLAPI 与官方源自动回退。
- **本地资源与存档管理**：支持扫描和解析本地 `mods/` 目录（启停、拖放安装、删除及基于 SHA1 的 Modrinth 更新检测）、世界存档 `.zip` 备份，以及本地游戏截图预览。
- **在线资源检索**：集成 Modrinth 公开 API，支持按版本与加载器筛选并下载模组、资源包与光影。
- **账号认证与 3D 皮肤预览**：支持微软正版登录、Authlib-Injector / LittleSkin 外置登录与离线模式；内置 3D 皮肤与披风预览、账号原装皮肤保留以及盔甲纹饰试穿。
- **运行环境与日志诊断**：支持本机 Java 探测与 Java 8 / 17 / 21 自动下载解压、配置本地持久化以及常见崩溃日志分析。

## 技术架构

- **原生后端（Rust / Tauri 2.0）**：负责版本下载与哈希校验、加载器安装、账号认证、本地文件管理与子进程调度。
- **桌面界面（React / TypeScript / Tailwind CSS v4）**：提供深色与浅色双主题切换，内嵌 HarmonyOS Sans 与 Noto Sans 字体。

## 下载

前往 [GitHub Releases](https://github.com/Fxfxey/Axis/releases/latest) 下载适用于 Windows x64 的最新安装包（支持 NSIS 安装程序与 MSI 安装包）。

## 开源协议与字体声明

- 本项目基于 **[MIT License](./LICENSE)** 开源，第三方依赖清单见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
- **内嵌字体版权声明**（完整许可文本见 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)）：
  - **HarmonyOS Sans**：Copyright © Huawei Device Co., Ltd. All rights reserved. 依据《HarmonyOS Sans 字体使用许可协议》嵌入与分发，不得单独售卖字体文件。
  - **Noto Sans**：Copyright © Google LLC，依据 **SIL Open Font License 1.1 (OFL-1.1)** 许可使用与分发。

## 免责声明

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**
>
> Minecraft 名称、品牌及游戏资源版权均归 Mojang AB / Microsoft 所有。
