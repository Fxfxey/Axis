# Axis Roadmap

## v0.3 — 现代 Mod 加载器真安装 + 本地磁盘全量真管理
- [ ] **现代加载器真实安装（1.20.1+）**
  - [ ] Fabric / Quilt：纯 Rust 拉取 Meta Profile JSON，合并依赖并自动下载至 `.lumina/libraries`
  - [ ] NeoForge / Forge (1.20.1+)：自动拉取官方 Installer 并执行无头安装与补丁处理器
- [ ] **本地磁盘全量真管理（同时支持隔离实例与外部 `.minecraft`）**
  - [ ] Mod 真实管理：扫描 `mods/*.jar` 与 `*.jar.disabled`，解析内部 `fabric.mod.json` / `mods.toml` 元信息；物理拨杆真实重命名启停；支持拖拽安装与删除
  - [ ] Mod 一键真更新：计算本地 `.jar` SHA1 并调用 Modrinth `version_files/update` 接口检测与更新
  - [ ] 存档真实管理：扫描 `saves/` 世界列表并支持一键 `.zip` 备份
  - [ ] 截图原图画廊：通过 Tauri Asset 协议真实渲染 `screenshots/*.png` 高清原图
  - [ ] 游戏原版贴图合规化：将 `public/mc-assets/` 移出 Git 仓库，改为运行时由 Rust 从本机已下载的 Minecraft JAR 动态提取缓存

## v0.4 — 账号认证完全闭环 + Java 自动下载 + 配置落盘
- [ ] 微软 OAuth2 设备码自动轮询、`XBL → XSTS → Minecraft Token` 换取与静默续期
- [ ] 外置登录（Authlib-Injector / LittleSkin）自动下载与 Yggdrasil 登录
- [ ] Java 8 / 17 / 21 一键从 Adoptium / BMCLAPI 自动下载解压至 `.lumina/runtimes/`
- [ ] 配置由 `localStorage` 迁移至 `.lumina/config/*.json` 真实本地文件

## v0.5 — 整合包生态 + 联机 + 跨平台 CI 分发
- [ ] Modrinth `.mrpack` 整合包拖拽/一键安装与前置依赖递归补全
- [ ] CurseForge 官方 API Key 支持
- [ ] P2P 局域网联机隧道后端与游戏游玩时长真实统计
- [ ] GitHub Actions 自动构建 Windows / macOS / Linux 安装包与内置更新检测
