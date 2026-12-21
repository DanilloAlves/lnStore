import { promises as fs } from "fs";
import path from "path";
import { getServerConfig, PUBLIC_CONFIG } from "./config";
import {
  DEFAULT_PRIORITY_CATEGORY_IDS,
  PRIORITY_CATEGORY_PRESETS,
} from "./content-filter";
import { getLiveUsdRate, type LiveExchangeRate } from "./exchange-rate";

export interface CuratedProductOverride {
  tituloPt?: string;
  categoriaPt?: string;
  descricaoPt?: string;
}

export interface ManagerSettings {
  cjCuratedPids: string[];
  cjCuratedOverrides: Record<string, CuratedProductOverride>;
  cjDefaultKeyword: string;
  priorityCategories: string[];
  curatedOnlyMode: boolean;
  blockedKeywords: string[];
  usdRateMode: "auto" | "manual";
  usdToBrlManual: number;
  usdSpreadPercent: number;
  profitMarginPercent: number;
  estimatedShippingUsd: number;
  icmsRatePercent: number;
  freeShippingThresholdBrl: number;
  cjOrderPayType: 2 | 3;
  updatedAt: string;
}

export type StorageBackend = "redis" | "file" | "memory";

export interface EffectiveStoreRuntime {
  settings: ManagerSettings;
  exchangeRate: LiveExchangeRate;
  storageBackend: StorageBackend;
  isVercelWithoutPersistentStorage: boolean;
}

const REDIS_KEY = "lnstore:manager_settings:v1";
const LOCAL_SETTINGS_FILE = path.join(process.cwd(), ".data", "settings.json");

const globalStore = globalThis as unknown as {
  __lnstoreSettingsCache?: { data: ManagerSettings; loadedAt: number };
};

function getRedisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() || process.env.UPSTASH_REDIS_REST_URL?.trim() || "";
  const token =
    process.env.KV_REST_API_TOKEN?.trim() || process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || "";

  if (url && token) {
    return { url: url.replace(/\/$/, ""), token };
  }
  return null;
}

export function getDefaultSettings(): ManagerSettings {
  const cfg = getServerConfig();
  return {
    cjCuratedPids: cfg.cjCuratedPids,
    cjCuratedOverrides: {},
    cjDefaultKeyword: cfg.cjDefaultKeyword,
    priorityCategories: [...DEFAULT_PRIORITY_CATEGORY_IDS],
    curatedOnlyMode: false,
    blockedKeywords: [],
    usdRateMode: "auto",
    usdToBrlManual: cfg.usdToBrl,
    usdSpreadPercent: 4,
    profitMarginPercent: Math.round(cfg.profitMargin * 100),
    estimatedShippingUsd: cfg.estimatedShippingUsd,
    icmsRatePercent: Math.round(cfg.icmsRate * 100),
    freeShippingThresholdBrl: PUBLIC_CONFIG.freeShippingThresholdBrl,
    cjOrderPayType: cfg.cjOrderPayType === 2 ? 2 : 3,
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeSettings(
  input: Partial<ManagerSettings>,
  base: ManagerSettings
): ManagerSettings {
  const rawPids = Array.isArray(input.cjCuratedPids)
    ? input.cjCuratedPids
    : base.cjCuratedPids;

  const cjCuratedPids = Array.from(
    new Set(
      rawPids
        .map((pid) => String(pid || "").trim())
        .filter((pid) => pid.length > 0 && pid.length <= 80)
    )
  ).slice(0, 60);

  const rawOverrides =
    input.cjCuratedOverrides && typeof input.cjCuratedOverrides === "object"
      ? input.cjCuratedOverrides
      : base.cjCuratedOverrides;

  const cjCuratedOverrides: Record<string, CuratedProductOverride> = {};
  for (const [pid, ov] of Object.entries(rawOverrides || {})) {
    if (!ov || typeof ov !== "object") continue;
    const cleanPid = pid.trim();
    if (!cleanPid) continue;
    cjCuratedOverrides[cleanPid] = {
      tituloPt: ov.tituloPt ? String(ov.tituloPt).trim().slice(0, 140) : undefined,
      categoriaPt: ov.categoriaPt ? String(ov.categoriaPt).trim().slice(0, 60) : undefined,
      descricaoPt: ov.descricaoPt ? String(ov.descricaoPt).trim().slice(0, 500) : undefined,
    };
  }

  const clamp = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(Math.max(n, min), max);
  };

  const validPresetIds = new Set(PRIORITY_CATEGORY_PRESETS.map((p) => p.id));
  const rawCategories = Array.isArray(input.priorityCategories)
    ? input.priorityCategories
    : base.priorityCategories;
  const priorityCategories = Array.from(
    new Set(
      rawCategories
        .map((id) => String(id || "").trim())
        .filter((id) => validPresetIds.has(id))
    )
  );

  const rawBlocked = Array.isArray(input.blockedKeywords)
    ? input.blockedKeywords
    : base.blockedKeywords;
  const blockedKeywords = Array.from(
    new Set(
      rawBlocked
        .map((w) => String(w || "").trim().toLowerCase())
        .filter((w) => w.length >= 2 && w.length <= 50)
    )
  ).slice(0, 80);

  return {
    cjCuratedPids,
    cjCuratedOverrides,
    cjDefaultKeyword:
      input.cjDefaultKeyword !== undefined
        ? String(input.cjDefaultKeyword).trim().slice(0, 100)
        : base.cjDefaultKeyword,
    priorityCategories,
    curatedOnlyMode:
      input.curatedOnlyMode !== undefined
        ? Boolean(input.curatedOnlyMode)
        : base.curatedOnlyMode,
    blockedKeywords,
    usdRateMode: input.usdRateMode === "manual" ? "manual" : "auto",
    usdToBrlManual: clamp(input.usdToBrlManual, base.usdToBrlManual, 1, 25),
    usdSpreadPercent: clamp(input.usdSpreadPercent, base.usdSpreadPercent, 0, 30),
    profitMarginPercent: clamp(input.profitMarginPercent, base.profitMarginPercent, 0, 400),
    estimatedShippingUsd: clamp(input.estimatedShippingUsd, base.estimatedShippingUsd, 0, 100),
    icmsRatePercent: clamp(input.icmsRatePercent, base.icmsRatePercent, 0, 35),
    freeShippingThresholdBrl: clamp(
      input.freeShippingThresholdBrl,
      base.freeShippingThresholdBrl,
      0,
      5000
    ),
    cjOrderPayType: Number(input.cjOrderPayType) === 2 ? 2 : 3,
    updatedAt: new Date().toISOString(),
  };
}

async function readFromRedis(): Promise<ManagerSettings | null> {
  const creds = getRedisCredentials();
  if (!creds) return null;

  try {
    const resp = await fetch(`${creds.url}/get/${encodeURIComponent(REDIS_KEY)}`, {
      headers: { Authorization: `Bearer ${creds.token}` },
      cache: "no-store",
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { result?: string | null };
    if (!json.result) return null;
    const parsed = JSON.parse(json.result) as Partial<ManagerSettings>;
    return sanitizeSettings(parsed, getDefaultSettings());
  } catch {
    return null;
  }
}

async function writeToRedis(settings: ManagerSettings): Promise<boolean> {
  const creds = getRedisCredentials();
  if (!creds) return false;

  try {
    const resp = await fetch(`${creds.url}/set/${encodeURIComponent(REDIS_KEY)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(JSON.stringify(settings)),
      cache: "no-store",
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function readFromLocalFile(): Promise<ManagerSettings | null> {
  try {
    const content = await fs.readFile(LOCAL_SETTINGS_FILE, "utf-8");
    const parsed = JSON.parse(content) as Partial<ManagerSettings>;
    return sanitizeSettings(parsed, getDefaultSettings());
  } catch {
    return null;
  }
}

async function writeToLocalFile(settings: ManagerSettings): Promise<boolean> {
  try {
    await fs.mkdir(path.dirname(LOCAL_SETTINGS_FILE), { recursive: true });
    await fs.writeFile(LOCAL_SETTINGS_FILE, JSON.stringify(settings, null, 2), "utf-8");
    return true;
  } catch {
    return false;
  }
}

export function detectStorageBackend(): StorageBackend {
  if (getRedisCredentials()) return "redis";
  if (process.env.VERCEL === "1") return "memory";
  return "file";
}

export async function getManagerSettings(forceReload = false): Promise<ManagerSettings> {
  const cached = globalStore.__lnstoreSettingsCache;
  if (!forceReload && cached && Date.now() - cached.loadedAt < 15_000) {
    return cached.data;
  }

  let loaded: ManagerSettings | null = null;
  if (getRedisCredentials()) {
    loaded = await readFromRedis();
  }
  if (!loaded && process.env.VERCEL !== "1") {
    loaded = await readFromLocalFile();
  }

  const finalSettings = loaded ?? cached?.data ?? getDefaultSettings();
  globalStore.__lnstoreSettingsCache = {
    data: finalSettings,
    loadedAt: Date.now(),
  };

  return finalSettings;
}

export async function saveManagerSettings(
  patch: Partial<ManagerSettings>
): Promise<{ settings: ManagerSettings; storageBackend: StorageBackend }> {
  const current = await getManagerSettings(true);
  const merged = sanitizeSettings(patch, current);

  let backend: StorageBackend = "memory";

  if (getRedisCredentials()) {
    const ok = await writeToRedis(merged);
    if (ok) backend = "redis";
  } else if (process.env.VERCEL !== "1") {
    const ok = await writeToLocalFile(merged);
    if (ok) backend = "file";
  }

  globalStore.__lnstoreSettingsCache = {
    data: merged,
    loadedAt: Date.now(),
  };

  return { settings: merged, storageBackend: backend };
}

export async function getEffectiveStoreRuntime(options?: {
  forceRefreshRate?: boolean;
  forceReloadSettings?: boolean;
}): Promise<EffectiveStoreRuntime> {
  const settings = await getManagerSettings(options?.forceReloadSettings);
  const exchangeRate = await getLiveUsdRate({
    mode: settings.usdRateMode,
    manualRate: settings.usdToBrlManual,
    spreadPercent: settings.usdSpreadPercent,
    forceRefresh: options?.forceRefreshRate,
  });

  const storageBackend = detectStorageBackend();
  const isVercelWithoutPersistentStorage =
    process.env.VERCEL === "1" && storageBackend !== "redis";

  return {
    settings,
    exchangeRate,
    storageBackend,
    isVercelWithoutPersistentStorage,
  };
}
