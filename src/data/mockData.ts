export type LoaderType =
  | "Vanilla"
  | "Fabric"
  | "NeoForge"
  | "Forge"
  | "Quilt"
  | "OptiFine"
  | "Cleanroom"
  | "LiteLoader"
  | "Legacy Fabric"
  | "Babric";

export type AuthType = "microsoft" | "authlib" | "offline";
export type ResourceSource = "Modrinth" | "CurseForge";
export type ResourceCategory = "modpack" | "mod" | "shader" | "resourcepack";

export interface ModItem {
  id: string;
  name: string;
  version: string;
  author: string;
  enabled: boolean;
  source: ResourceSource;
  hasUpdate?: boolean;
  latestVersion?: string;
  dependencies?: string[];
  description: string;
  filename?: string;
  sha1?: string;
  sizeBytes?: number;
  path?: string;
  updateDownloadUrl?: string;
  updateFilename?: string;
  updateSha1?: string;
}

export interface WorldSave {
  id: string;
  name: string;
  mode: string;
  lastPlayed: string;
  size: string;
  seed: string;
  folderName?: string;
  path?: string;
  iconPath?: string;
  sizeBytes?: number;
}

export interface InstanceItem {
  id: string;
  name: string;
  mcVersion: string;
  loader: LoaderType;
  loaderVersion: string;
  javaVersion: string;
  javaPath?: string;
  memoryMb: number;
  playTimeHours: number;
  lastPlayed: string;
  modCount: number;
  bannerGradient: string;
  accentColor: string;
  iconDataUrl?: string;
  presetIcon?: "grass" | "anvil" | "fox" | "fabric" | "quilt" | "optifine";
  gameDirMode?: "isolated" | "external";
  externalDirPath?: string;
  tag: string;
  description: string;
  mods: ModItem[];
  saves: WorldSave[];
}

export interface AccountItem {
  id: string;
  username: string;
  uuid: string;
  type: AuthType;
  serverName?: string;
  serverUrl?: string;
  accessToken?: string;
  refreshToken?: string;
  clientToken?: string;
  expiresAtMs?: number;
  skinPrimary: string;
  skinSecondary: string;
  skinEyes: string;
  skinDataUrl?: string;
  skinModel?: "default" | "slim";
  capeId?: string;
  capeName?: string;
  accountSkinDataUrl?: string;
  accountSkinModel?: "default" | "slim";
  accountCapeId?: string;
}

export interface DiscoverResource {
  id: string;
  name: string;
  summary: string;
  author: string;
  category: ResourceCategory;
  source: ResourceSource;
  downloads: string;
  mcVersions: string[];
  loaders: LoaderType[];
  iconBg: string;
  iconText: string;
  updatedAt: string;
}

export interface ScreenshotItem {
  id: string;
  title: string;
  instanceId: string;
  instanceName: string;
  takenAt: string;
  resolution: string;
  shader: string;
  gradient: string;
  path?: string;
  modifiedMs?: number;
}

export interface DownloadTask {
  id: string;
  title: string;
  subtitle: string;
  progress: number;
  speed: string;
  mirror: string;
  status: "downloading" | "verifying" | "completed" | "paused";
}

export interface JavaRuntime {
  id: string;
  version: string;
  vendor: string;
  path: string;
  installed: boolean;
  recommendedFor: string;
}

export interface LogEntry {
  id: string;
  time: string;
  level: "INFO" | "WARN" | "ERROR";
  thread: string;
  message: string;
}
