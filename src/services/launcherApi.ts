import {
  DiscoverResource,
  JavaRuntime,
  LoaderType,
  ResourceCategory,
} from "@/data/mockData";

export type McVersionCategory = "release" | "snapshot" | "april_fools" | "old";

export interface McVersionItem {
  id: string;
  type: "release" | "snapshot" | "old_beta" | "old_alpha" | string;
  category: McVersionCategory;
  releaseTime: string;
  url: string;
}

export interface MirrorPingResult {
  id: string;
  name: string;
  latencyMs: number | null;
  ok: boolean;
}

export interface LiveDiscoverResource extends DiscoverResource {
  iconUrl?: string;
  slug?: string;
}

export interface ModrinthVersionFile {
  id: string;
  name: string;
  versionNumber: string;
  versionType: "release" | "beta" | "alpha" | string;
  gameVersions: string[];
  loaders: string[];
  filename: string;
  downloadUrl: string;
  sizeBytes: number;
  sha1?: string;
  dependencies: Array<{ projectId: string | null; dependencyType: string }>;
  datePublished: string;
}

const APRIL_FOOLS_EXACT = new Set([
  "25w14craftmine",
  "24w14potato",
  "23w13a_or_b",
  "22w13oneblockatatime",
  "20w14infinite",
  "20w14∞",
  "3D Shareware v1.34",
  "1.RV-Pre1",
  "15w14a",
]);

export function classifyMcVersion(id: string, type: string): McVersionCategory {
  const lower = id.toLowerCase();
  if (
    APRIL_FOOLS_EXACT.has(id) ||
    lower.includes("potato") ||
    lower.includes("craftmine") ||
    lower.includes("infinite") ||
    lower.includes("shareware") ||
    lower.includes("oneblock") ||
    lower.includes("a_or_b")
  ) {
    return "april_fools";
  }
  if (type === "old_beta" || type === "old_alpha") {
    return "old";
  }
  if (type === "release") {
    return "release";
  }
  return "snapshot";
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

function formatDownloads(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.max(0, Math.floor(diffMs / 86_400_000));
  if (days === 0) return "今天";
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 周前`;
  return `${Math.floor(days / 30)} 个月前`;
}

function mapModrinthLoaders(categories: string[]): LoaderType[] {
  const map: Record<string, LoaderType> = {
    fabric: "Fabric",
    neoforge: "NeoForge",
    forge: "Forge",
    quilt: "Quilt",
  };
  const matched = categories
    .map((c) => map[c.toLowerCase()])
    .filter((v): v is LoaderType => Boolean(v));
  return matched.length > 0 ? Array.from(new Set(matched)) : ["Vanilla"];
}

/**
 * Real-time search against Modrinth v2 API.
 */
export async function searchModrinthResources(params: {
  query: string;
  category: "all" | ResourceCategory;
  limit?: number;
}): Promise<{ items: LiveDiscoverResource[]; isLive: boolean }> {
  const { query, category, limit = 16 } = params;

  const facets: string[][] = [];
  if (category !== "all") {
    facets.push([`project_type:${category}`]);
  }

  const url = new URL("https://api.modrinth.com/v2/search");
  if (query.trim()) url.searchParams.set("query", query.trim());
  if (facets.length > 0) url.searchParams.set("facets", JSON.stringify(facets));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("index", query.trim() ? "relevance" : "downloads");

  try {
    const data = await fetchJsonWithTimeout<{
      hits: Array<{
        project_id: string;
        slug: string;
        title: string;
        description: string;
        author: string;
        project_type: ResourceCategory;
        downloads: number;
        versions: string[];
        categories: string[];
        icon_url: string | null;
        date_modified: string;
      }>;
    }>(url.toString(), 6000);

    const items: LiveDiscoverResource[] = data.hits.map((hit) => ({
      id: hit.project_id,
      slug: hit.slug,
      name: hit.title,
      summary: hit.description || "暂无简介",
      author: hit.author || "Unknown",
      category: hit.project_type,
      source: "Modrinth",
      downloads: formatDownloads(hit.downloads),
      mcVersions: hit.versions.slice(-4).reverse(),
      loaders: mapModrinthLoaders(hit.categories || []),
      iconBg: "from-zinc-700 to-zinc-900",
      iconText: hit.title.slice(0, 2).toUpperCase(),
      iconUrl: hit.icon_url || undefined,
      updatedAt: formatRelativeDate(hit.date_modified),
    }));

    return { items, isLive: true };
  } catch {
    return { items: [], isLive: false };
  }
}

/**
 * Fetch ALL Minecraft versions with fast multi-source fallback:
 * Tauri Rust core -> BMCLAPI proxy -> Mojang proxy -> Direct Mojang CORS.
 */
export async function fetchMinecraftVersions(mirror: string): Promise<{
  versions: McVersionItem[];
  latestRelease: string;
  sourceLabel: string;
  isLive: boolean;
}> {
  type RawManifest = {
    latest: { release: string; snapshot: string };
    versions: Array<{ id: string; type: string; releaseTime: string; url: string }>;
  };

  const normalize = (manifest: RawManifest, sourceLabel: string) => ({
    latestRelease: manifest.latest.release,
    sourceLabel,
    isLive: true,
    versions: manifest.versions.map((v) => ({
      ...v,
      category: classifyMcVersion(v.id, v.type),
    })),
  });

  if (isTauriRuntime()) {
    try {
      const manifest = await tauriInvoke<RawManifest>("fetch_mc_versions", { mirror });
      return normalize(manifest, `${mirror} (Rust Core)`);
    } catch {
      // fall through to direct HTTP fallback
    }
  }

  const candidates =
    mirror === "BMCLAPI"
      ? [
          { label: "BMCLAPI", url: "/api/bmclapi/mc/game/version_manifest_v2.json", timeout: 3500 },
          { label: "Mojang 官方源", url: "/api/mojang/mc/game/version_manifest_v2.json", timeout: 5000 },
          {
            label: "Mojang 直连",
            url: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
            timeout: 6000,
          },
        ]
      : [
          { label: "Mojang 官方源", url: "/api/mojang/mc/game/version_manifest_v2.json", timeout: 4500 },
          {
            label: "Mojang 直连",
            url: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
            timeout: 5500,
          },
          { label: "BMCLAPI", url: "/api/bmclapi/mc/game/version_manifest_v2.json", timeout: 4000 },
        ];

  for (const c of candidates) {
    try {
      const manifest = await fetchJsonWithTimeout<RawManifest>(c.url, c.timeout);
      if (manifest?.versions?.length > 10) {
        return normalize(manifest, c.label);
      }
    } catch {
      // try next candidate
    }
  }

  const fallbackRaw = [
    { id: "1.21.4", type: "release", releaseTime: "2024-12-03", url: "" },
    { id: "1.21.1", type: "release", releaseTime: "2024-08-08", url: "" },
    { id: "1.20.4", type: "release", releaseTime: "2023-12-07", url: "" },
    { id: "1.20.1", type: "release", releaseTime: "2023-06-12", url: "" },
    { id: "1.19.2", type: "release", releaseTime: "2022-08-05", url: "" },
    { id: "1.16.5", type: "release", releaseTime: "2021-01-15", url: "" },
    { id: "1.12.2", type: "release", releaseTime: "2017-09-18", url: "" },
  ];

  return {
    latestRelease: "1.21.4",
    sourceLabel: "离线预设",
    isLive: false,
    versions: fallbackRaw.map((v) => ({ ...v, category: "release" as const })),
  };
}

/**
 * Fetch real loader versions for Fabric / Quilt given a Minecraft version.
 */
export async function fetchLoaderVersions(
  mcVersion: string,
  loader: LoaderType
): Promise<string[]> {
  try {
    if (loader === "Fabric") {
      const data = await fetchJsonWithTimeout<Array<{ loader: { version: string } }>>(
        `https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`,
        4500
      );
      return data.slice(0, 20).map((d) => d.loader.version);
    }
    if (loader === "Quilt") {
      const data = await fetchJsonWithTimeout<Array<{ loader: { version: string } }>>(
        `https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mcVersion)}`,
        4500
      );
      return data.slice(0, 20).map((d) => d.loader.version);
    }
  } catch {
    // ignore and return empty
  }
  return [];
}

/**
 * Fetch real downloadable versions and dependency metadata for a Modrinth project.
 */
export async function fetchModrinthProjectVersions(
  projectId: string
): Promise<ModrinthVersionFile[]> {
  try {
    const data = await fetchJsonWithTimeout<
      Array<{
        id: string;
        name: string;
        version_number: string;
        version_type: string;
        game_versions: string[];
        loaders: string[];
        date_published: string;
        dependencies: Array<{ project_id: string | null; dependency_type: string }>;
        files: Array<{
          url: string;
          filename: string;
          primary: boolean;
          size: number;
          hashes?: { sha1?: string };
        }>;
      }>
    >(`https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version`, 6000);

    return data.slice(0, 30).map((v) => {
      const primaryFile = v.files.find((f) => f.primary) ?? v.files[0];
      return {
        id: v.id,
        name: v.name,
        versionNumber: v.version_number,
        versionType: v.version_type,
        gameVersions: v.game_versions,
        loaders: v.loaders,
        filename: primaryFile?.filename ?? `${v.version_number}.jar`,
        downloadUrl: primaryFile?.url ?? "",
        sizeBytes: primaryFile?.size ?? 0,
        sha1: primaryFile?.hashes?.sha1,
        dependencies: (v.dependencies || []).map((d) => ({
          projectId: d.project_id,
          dependencyType: d.dependency_type,
        })),
        datePublished: v.date_published,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Real latency benchmark for BMCLAPI & Mojang Official endpoints.
 */
export async function benchmarkMirrors(): Promise<MirrorPingResult[]> {
  if (isTauriRuntime()) {
    try {
      const raw = await tauriInvoke<
        Array<{ id: string; name: string; latency_ms: number | null; ok: boolean }>
      >("ping_mirrors");
      return raw.map((r) => ({
        id: r.id,
        name: r.name,
        latencyMs: r.latency_ms,
        ok: r.ok,
      }));
    } catch {
      // fall through
    }
  }

  const targets = [
    { id: "BMCLAPI", name: "BMCLAPI 国内加速", url: "/api/bmclapi/mc/game/version_manifest_v2.json" },
    { id: "Official", name: "Mojang 官方源", url: "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json" },
  ];

  return Promise.all(
    targets.map(async (t) => {
      const start = performance.now();
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(t.url, { method: "HEAD", cache: "no-store", signal: controller.signal });
        const ms = Math.round(performance.now() - start);
        return { id: t.id, name: t.name, latencyMs: ms, ok: res.ok };
      } catch {
        return { id: t.id, name: t.name, latencyMs: null, ok: false };
      } finally {
        window.clearTimeout(timer);
      }
    })
  );
}

export async function scanLocalJavaRuntimes(): Promise<JavaRuntime[]> {
  if (isTauriRuntime()) {
    try {
      const raw = await tauriInvoke<
        Array<{
          id: string;
          version: string;
          vendor: string;
          path: string;
          installed: boolean;
          recommended_for: string;
        }>
      >("scan_java_runtimes");
      return raw.map((j) => ({
        id: j.id,
        version: j.version,
        vendor: j.vendor,
        path: j.path,
        installed: j.installed,
        recommendedFor: j.recommended_for,
      }));
    } catch {
      // fallback
    }
  }
  return [];
}

export async function invokeScanLocalScreenshots(): Promise<
  Array<{ filename: string; instance_id: string; path: string; size_bytes: number }>
> {
  if (!isTauriRuntime()) return [];
  try {
    return await tauriInvoke("scan_local_screenshots");
  } catch {
    return [];
  }
}

export function loadPersistedState<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`lumina:${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function savePersistedState<T>(key: string, value: T): void {
  try {
    localStorage.setItem(`lumina:${key}`, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export interface NativeDownloadEvent {
  task_id: string;
  title: string;
  progress: number;
  speed_mbps: number;
  status: "downloading" | "completed" | string;
}

export interface NativeGameLogEvent {
  instance_id: string;
  level: "INFO" | "WARN" | "ERROR" | string;
  thread: string;
  message: string;
}

export async function invokeNativeInstallVersion(
  mcVersion: string,
  mirror: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<string>("install_minecraft_version", { mcVersion, mirror });
}

export async function invokeNativeDownloadMod(params: {
  taskId: string;
  instanceId: string;
  filename: string;
  url: string;
  sha1?: string;
  mirror: string;
}): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<string>("download_mod_file", params);
}

export async function invokeNativeLaunch(req: {
  instance_id: string;
  mc_version: string;
  loader: string;
  java_path: string;
  memory_mb: number;
  username: string;
  uuid: string;
  access_token: string;
  auth_type: string;
  authlib_server?: string;
  external_dir_path?: string;
}): Promise<number | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<number>("launch_instance", { req });
}

export async function invokeStopInstance(instanceId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return tauriInvoke<boolean>("stop_instance", { instanceId });
}

export async function invokeOpenLocalFolder(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await tauriInvoke<void>("open_local_folder", { path });
  return true;
}

export async function invokeDeleteInstanceFolder(instanceId: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  await tauriInvoke<void>("delete_instance_folder", { instanceId });
  return true;
}

export interface ImportedDotMcVersion {
  name: string;
  mc_version: string;
  loader: string;
  mod_count: number;
  path: string;
}

export async function invokeScanDotMinecraft(
  path: string
): Promise<ImportedDotMcVersion[]> {
  if (!isTauriRuntime()) {
    return [
      {
        name: "1.20.1-Forge_47.3",
        mc_version: "1.20.1",
        loader: "Forge",
        mod_count: 58,
        path: `${path}\\versions\\1.20.1-Forge_47.3`,
      },
      {
        name: "1.21.4-Fabric",
        mc_version: "1.21.4",
        loader: "Fabric",
        mod_count: 24,
        path: `${path}\\versions\\1.21.4-Fabric`,
      },
    ];
  }
  return tauriInvoke<ImportedDotMcVersion[]>("scan_dot_minecraft", { path });
}

export interface MsDeviceCodeInfo {
  user_code: string;
  device_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
  message?: string;
}

export async function invokeStartMsDeviceLogin(): Promise<MsDeviceCodeInfo | null> {
  if (!isTauriRuntime()) return null;
  return tauriInvoke<MsDeviceCodeInfo>("start_ms_device_login", { clientId: null });
}

export async function subscribeNativeEvents(handlers: {
  onDownloadProgress: (ev: NativeDownloadEvent) => void;
  onGameLog: (ev: NativeGameLogEvent) => void;
  onGameExited?: (ev: { instance_id: string; exit_code: number }) => void;
}): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  try {
    const { listen } = await import("@tauri-apps/api/event");
    const un1 = await listen<NativeDownloadEvent>("download-progress", (e) =>
      handlers.onDownloadProgress(e.payload)
    );
    const un2 = await listen<NativeGameLogEvent>("game-log", (e) =>
      handlers.onGameLog(e.payload)
    );
    const un3 = await listen<{ instance_id: string; exit_code: number }>(
      "game-exited",
      (e) => handlers.onGameExited?.(e.payload)
    );
    return () => {
      un1();
      un2();
      un3();
    };
  } catch {
    return () => {};
  }
}
