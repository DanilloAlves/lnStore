import { promises as fs } from "fs";
import path from "path";
import Redis from "ioredis";
import {
  buildAdmitadPartnerDeeplink,
  DEFAULT_ADMITAD_ALIBABA_BASE_URL,
  DEFAULT_ADMITAD_GEEKBUYING_BASE_URL,
} from "./admitad-feed";
import { getServerConfig, PUBLIC_CONFIG } from "./config";
import {
  DEFAULT_PRIORITY_CATEGORY_IDS,
  isBlockedProductContent,
  PRIORITY_CATEGORY_PRESETS,
} from "./content-filter";
import {
  buildDhgateAffiliateUrl,
  type DhgateOAuthTokens,
} from "./dhgate-client";
import { getLiveUsdRate, type LiveExchangeRate } from "./exchange-rate";
import { isMercadoPagoConfigured } from "./mercadopago";
import { arredondarPsicologico, calcularPrecoBrasil } from "./pricing";
import type { PricingBreakdown, Product, PublicPaymentOptions } from "./types";

export interface CuratedProductOverride {
  tituloPt?: string;
  categoriaPt?: string;
  descricaoPt?: string;
}

export type PriceSyncStatus = "ok" | "atualizado" | "bloqueado" | "erro";

export interface CustomSupplierProduct {
  id: string;
  fonte: "shopee" | "aliexpress" | "admitad" | "dhgate" | "banggood" | "1688";
  fornecedorLabel?: string;
  sku: string;
  titulo: string;
  categoria: string;
  descricao: string;
  imagem: string;
  fornecedorUrl: string;
  custoMoeda: "BRL" | "USD" | "CNY";
  custoOriginal: number;
  prazoEntrega: string;
  modoAfiliado?: boolean;
  ativo: boolean;
  precoAnterior?: number;
  ultimaVerificacaoPreco?: string;
  ultimoStatusPreco?: PriceSyncStatus;
  ultimoErroPreco?: string;
}

export interface SavedAdmitadFeed {
  id: string;
  lojaNome: string;
  feedUrl: string;
  keyword?: string;
  maxPriceBrl?: number;
  limit: number;
  ativo: boolean;
  lastSyncAt?: string;
  lastSyncCount?: number;
  lastSyncUpdated?: number;
  lastSyncError?: string;
}

export interface ManagerSettings {
  cjCuratedPids: string[];
  cjCuratedOverrides: Record<string, CuratedProductOverride>;
  cjDefaultKeyword: string;
  priorityCategories: string[];
  curatedOnlyMode: boolean;
  prioritizeChinaLowCost: boolean;
  maxSourceCostUsd: number;
  blockedKeywords: string[];
  enableCjCatalog: boolean;
  enableShopeeApi: boolean;
  enableAliExpressApi: boolean;
  enableDhgateCatalog: boolean;
  enableAdmitadCatalog: boolean;
  enableBanggoodApi: boolean;
  enable1688Api: boolean;
  admitadAlibabaBaseUrl?: string;
  admitadGeekbuyingBaseUrl?: string;
  admitadFeeds: SavedAdmitadFeed[];
  dhgateAuth?: DhgateOAuthTokens | null;
  shopeeSalesMode: "affiliate" | "resale";
  aliexpressSalesMode: "affiliate" | "resale";
  curatedShopeeIds: string[];
  curatedAliExpressIds: string[];
  curatedBanggoodIds: string[];
  curated1688Ids: string[];
  customSupplierProducts: CustomSupplierProduct[];
  creditCardEnabled: boolean;
  maxInstallments: number;
  pixDiscountPercent: number;
  usdRateMode: "auto" | "manual";
  usdToBrlManual: number;
  usdSpreadPercent: number;
  profitMarginPercent: number;
  estimatedShippingUsd: number;
  icmsRatePercent: number;
  freeShippingThresholdBrl: number;
  cjOrderPayType: 2 | 3;
  autoPriceSyncEnabled?: boolean;
  lastPriceSyncAt?: string;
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
  __lnstoreIoRedis?: Redis;
  __lnstoreIoRedisUrl?: string;
};

/**
 * Detecta conexão Redis TCP nativa (ex.: Redis Free 30MB na Vercel -> REDIS_URL=redis://...)
 */
function getTcpRedisUrl(): string | null {
  const direct =
    process.env.REDIS_URL?.trim() ||
    process.env.KV_URL?.trim() ||
    process.env.STORAGE_REDIS_URL?.trim() ||
    "";
  if (direct.startsWith("redis://") || direct.startsWith("rediss://")) {
    return direct;
  }

  for (const [key, val] of Object.entries(process.env)) {
    if (
      (key.endsWith("_REDIS_URL") || key.endsWith("_KV_URL")) &&
      val &&
      (val.trim().startsWith("redis://") || val.trim().startsWith("rediss://"))
    ) {
      return val.trim();
    }
  }
  return null;
}

function getTcpRedisClient(): Redis | null {
  const url = getTcpRedisUrl();
  if (!url) return null;

  if (
    globalStore.__lnstoreIoRedis &&
    globalStore.__lnstoreIoRedisUrl === url &&
    globalStore.__lnstoreIoRedis.status !== "end"
  ) {
    return globalStore.__lnstoreIoRedis;
  }

  const client = new Redis(url, {
    maxRetriesPerRequest: 2,
    connectTimeout: 5000,
    enableOfflineQueue: true,
    tls: url.startsWith("rediss://") ? {} : undefined,
  });

  client.on("error", (err) => {
    console.warn("Aviso Redis TCP:", err.message);
  });

  globalStore.__lnstoreIoRedis = client;
  globalStore.__lnstoreIoRedisUrl = url;
  return client;
}

function getRedisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.STORAGE_REST_API_URL?.trim() ||
    "";
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.STORAGE_REST_API_TOKEN?.trim() ||
    "";

  if (url && token) {
    return { url: url.replace(/\/$/, ""), token };
  }

  // Detecta também variáveis com prefixo customizado criado pela Vercel Marketplace (ex.: LNSTORE_KV_REST_API_URL)
  for (const [key, val] of Object.entries(process.env)) {
    if (key.endsWith("_REST_API_URL") && val?.trim()) {
      const prefix = key.slice(0, -"_REST_API_URL".length);
      const matchingToken = process.env[`${prefix}_REST_API_TOKEN`]?.trim();
      if (matchingToken) {
        return { url: val.trim().replace(/\/$/, ""), token: matchingToken };
      }
    }
    if (key.endsWith("_REDIS_REST_URL") && val?.trim()) {
      const prefix = key.slice(0, -"_REDIS_REST_URL".length);
      const matchingToken = process.env[`${prefix}_REDIS_REST_TOKEN`]?.trim();
      if (matchingToken) {
        return { url: val.trim().replace(/\/$/, ""), token: matchingToken };
      }
    }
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
    prioritizeChinaLowCost: true,
    maxSourceCostUsd: 35,
    blockedKeywords: [],
    enableCjCatalog: false,
    enableShopeeApi: true,
    enableAliExpressApi: true,
    enableDhgateCatalog: true,
    enableAdmitadCatalog: true,
    enableBanggoodApi: true,
    enable1688Api: true,
    admitadAlibabaBaseUrl:
      process.env.ADMITAD_ALIBABA_BASE_URL?.trim() || DEFAULT_ADMITAD_ALIBABA_BASE_URL,
    admitadGeekbuyingBaseUrl:
      process.env.ADMITAD_GEEKBUYING_BASE_URL?.trim() ||
      DEFAULT_ADMITAD_GEEKBUYING_BASE_URL,
    admitadFeeds: [],
    dhgateAuth: undefined,
    shopeeSalesMode: "affiliate",
    aliexpressSalesMode: "affiliate",
    curatedShopeeIds: [],
    curatedAliExpressIds: [],
    curatedBanggoodIds: [],
    curated1688Ids: [],
    customSupplierProducts: [],
    creditCardEnabled: true,
    maxInstallments: 12,
    pixDiscountPercent: 0,
    usdRateMode: "auto",
    usdToBrlManual: cfg.usdToBrl,
    usdSpreadPercent: 4,
    profitMarginPercent: Math.round(cfg.profitMargin * 100),
    estimatedShippingUsd: cfg.estimatedShippingUsd,
    icmsRatePercent: Math.round(cfg.icmsRate * 100),
    freeShippingThresholdBrl: PUBLIC_CONFIG.freeShippingThresholdBrl,
    cjOrderPayType: cfg.cjOrderPayType === 2 ? 2 : 3,
    autoPriceSyncEnabled: true,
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

  const rawCustom = Array.isArray(input.customSupplierProducts)
    ? input.customSupplierProducts
    : base.customSupplierProducts;

  const customSupplierProducts: CustomSupplierProduct[] = rawCustom
    .filter((item): item is CustomSupplierProduct => Boolean(item && typeof item === "object"))
    .map((item, idx) => {
      const fonte: CustomSupplierProduct["fonte"] =
        item.fonte === "shopee"
          ? "shopee"
          : item.fonte === "aliexpress"
            ? "aliexpress"
            : item.fonte === "admitad"
              ? "admitad"
              : item.fonte === "dhgate"
                ? "dhgate"
                : item.fonte === "1688"
                  ? "1688"
                  : "banggood";
      const cleanId =
        String(item.id || "").trim() || `${fonte}-${Date.now()}-${idx}`;
      const custoMoeda: CustomSupplierProduct["custoMoeda"] =
        item.custoMoeda === "BRL"
          ? "BRL"
          : item.custoMoeda === "CNY"
            ? "CNY"
            : "USD";
      return {
        id: cleanId.slice(0, 60),
        fonte,
        fornecedorLabel: item.fornecedorLabel
          ? String(item.fornecedorLabel).trim().slice(0, 40)
          : undefined,
        sku: String(item.sku || cleanId).trim().toUpperCase().slice(0, 40),
        titulo: String(item.titulo || "Produto Importado").trim().slice(0, 140),
        categoria: String(item.categoria || "Automotivo").trim().slice(0, 60),
        descricao: String(
          item.descricao ||
            "Produto selecionado diretamente do fornecedor parceiro com rastreio completo."
        )
          .trim()
          .slice(0, 600),
        imagem: (() => {
          const rawImg = String(item.imagem || "").trim();
          if (rawImg.startsWith("data:image/") && rawImg.length <= 160_000) {
            return rawImg;
          }
          return rawImg.slice(0, 600) || "/images/products/suporte-magnetico.jpg";
        })(),
        fornecedorUrl: String(item.fornecedorUrl || "").trim().slice(0, 700),
        custoMoeda,
        custoOriginal: clamp(item.custoOriginal, 10, 0.5, 50000),
        prazoEntrega: String(
          item.prazoEntrega ||
            (fonte === "shopee" ? "5 a 14 dias úteis" : "12 a 25 dias corridos")
        )
          .trim()
          .slice(0, 40),
        modoAfiliado: Boolean(item.modoAfiliado),
        ativo: item.ativo !== false,
        precoAnterior:
          item.precoAnterior !== undefined &&
          Number.isFinite(Number(item.precoAnterior)) &&
          Number(item.precoAnterior) > 0
            ? clamp(item.precoAnterior, 0, 0.5, 50000)
            : undefined,
        ultimaVerificacaoPreco: item.ultimaVerificacaoPreco
          ? String(item.ultimaVerificacaoPreco).trim().slice(0, 40)
          : undefined,
        ultimoStatusPreco:
          item.ultimoStatusPreco === "ok" ||
          item.ultimoStatusPreco === "atualizado" ||
          item.ultimoStatusPreco === "bloqueado" ||
          item.ultimoStatusPreco === "erro"
            ? item.ultimoStatusPreco
            : undefined,
        ultimoErroPreco: item.ultimoErroPreco
          ? String(item.ultimoErroPreco).trim().slice(0, 180)
          : undefined,
      };
    })
    .filter((item) => item.titulo.length >= 2)
    .slice(0, 200);

  const sanitizeIdList = (raw: unknown, fallback: string[]) =>
    Array.from(
      new Set(
        (Array.isArray(raw) ? raw : fallback)
          .map((id) => String(id || "").trim())
          .filter((id) => id.length > 0 && id.length <= 60)
      )
    ).slice(0, 60);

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
    prioritizeChinaLowCost:
      input.prioritizeChinaLowCost !== undefined
        ? Boolean(input.prioritizeChinaLowCost)
        : base.prioritizeChinaLowCost,
    maxSourceCostUsd: clamp(input.maxSourceCostUsd, base.maxSourceCostUsd, 0, 500),
    blockedKeywords,
    enableCjCatalog:
      input.enableCjCatalog !== undefined
        ? Boolean(input.enableCjCatalog)
        : base.enableCjCatalog,
    enableShopeeApi:
      input.enableShopeeApi !== undefined
        ? Boolean(input.enableShopeeApi)
        : base.enableShopeeApi,
    enableAliExpressApi:
      input.enableAliExpressApi !== undefined
        ? Boolean(input.enableAliExpressApi)
        : base.enableAliExpressApi,
    enableDhgateCatalog:
      input.enableDhgateCatalog !== undefined
        ? Boolean(input.enableDhgateCatalog)
        : base.enableDhgateCatalog,
    enableAdmitadCatalog:
      input.enableAdmitadCatalog !== undefined
        ? Boolean(input.enableAdmitadCatalog)
        : base.enableAdmitadCatalog,
    enableBanggoodApi:
      input.enableBanggoodApi !== undefined
        ? Boolean(input.enableBanggoodApi)
        : base.enableBanggoodApi,
    enable1688Api:
      input.enable1688Api !== undefined
        ? Boolean(input.enable1688Api)
        : base.enable1688Api,
    admitadAlibabaBaseUrl:
      input.admitadAlibabaBaseUrl !== undefined
        ? String(input.admitadAlibabaBaseUrl || "").trim().slice(0, 300) ||
          DEFAULT_ADMITAD_ALIBABA_BASE_URL
        : base.admitadAlibabaBaseUrl || DEFAULT_ADMITAD_ALIBABA_BASE_URL,
    admitadGeekbuyingBaseUrl:
      input.admitadGeekbuyingBaseUrl !== undefined
        ? String(input.admitadGeekbuyingBaseUrl || "").trim().slice(0, 300) ||
          DEFAULT_ADMITAD_GEEKBUYING_BASE_URL
        : base.admitadGeekbuyingBaseUrl || DEFAULT_ADMITAD_GEEKBUYING_BASE_URL,
    admitadFeeds: Array.isArray(input.admitadFeeds)
      ? input.admitadFeeds
          .filter(
            (f): f is SavedAdmitadFeed =>
              Boolean(f && typeof f === "object" && String(f.feedUrl || "").startsWith("http"))
          )
          .map((f, idx) => ({
            id:
              String(f.id || "").trim().slice(0, 50) ||
              `feed-${Date.now().toString(36)}-${idx}`,
            lojaNome: String(f.lojaNome || "Admitad").trim().slice(0, 50),
            feedUrl: String(f.feedUrl).trim().slice(0, 900),
            keyword: f.keyword ? String(f.keyword).trim().slice(0, 120) : undefined,
            maxPriceBrl:
              f.maxPriceBrl && Number(f.maxPriceBrl) > 0
                ? clamp(f.maxPriceBrl, 0, 1, 50000)
                : undefined,
            limit: Math.round(clamp(f.limit, 24, 1, 80)),
            ativo: f.ativo !== false,
            lastSyncAt: f.lastSyncAt ? String(f.lastSyncAt).trim().slice(0, 40) : undefined,
            lastSyncCount:
              f.lastSyncCount !== undefined ? Math.max(0, Number(f.lastSyncCount) || 0) : undefined,
            lastSyncUpdated:
              f.lastSyncUpdated !== undefined
                ? Math.max(0, Number(f.lastSyncUpdated) || 0)
                : undefined,
            lastSyncError: f.lastSyncError
              ? String(f.lastSyncError).trim().slice(0, 200)
              : undefined,
          }))
          .slice(0, 12)
      : base.admitadFeeds || [],
    dhgateAuth:
      input.dhgateAuth === null
        ? undefined
        : input.dhgateAuth &&
            typeof input.dhgateAuth === "object" &&
            input.dhgateAuth.accessToken
          ? {
              accessToken: String(input.dhgateAuth.accessToken).trim().slice(0, 500),
              refreshToken: String(input.dhgateAuth.refreshToken || "").trim().slice(0, 500),
              expiresAt: String(input.dhgateAuth.expiresAt || "").trim().slice(0, 40),
              scope: input.dhgateAuth.scope
                ? String(input.dhgateAuth.scope).trim().slice(0, 80)
                : undefined,
              updatedAt:
                String(input.dhgateAuth.updatedAt || "").trim().slice(0, 40) ||
                new Date().toISOString(),
            }
          : base.dhgateAuth,
    shopeeSalesMode:
      input.shopeeSalesMode === "resale"
        ? "resale"
        : input.shopeeSalesMode === "affiliate"
          ? "affiliate"
          : base.shopeeSalesMode,
    aliexpressSalesMode:
      input.aliexpressSalesMode === "resale"
        ? "resale"
        : input.aliexpressSalesMode === "affiliate"
          ? "affiliate"
          : base.aliexpressSalesMode,
    curatedShopeeIds: sanitizeIdList(input.curatedShopeeIds, base.curatedShopeeIds),
    curatedAliExpressIds: sanitizeIdList(
      input.curatedAliExpressIds,
      base.curatedAliExpressIds
    ),
    curatedBanggoodIds: sanitizeIdList(input.curatedBanggoodIds, base.curatedBanggoodIds),
    curated1688Ids: sanitizeIdList(input.curated1688Ids, base.curated1688Ids),
    customSupplierProducts,
    creditCardEnabled:
      input.creditCardEnabled !== undefined
        ? Boolean(input.creditCardEnabled)
        : base.creditCardEnabled,
    maxInstallments: Math.round(clamp(input.maxInstallments, base.maxInstallments, 1, 12)),
    pixDiscountPercent: clamp(input.pixDiscountPercent, base.pixDiscountPercent, 0, 25),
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
    autoPriceSyncEnabled:
      input.autoPriceSyncEnabled !== undefined
        ? Boolean(input.autoPriceSyncEnabled)
        : base.autoPriceSyncEnabled !== false,
    lastPriceSyncAt:
      input.lastPriceSyncAt !== undefined
        ? String(input.lastPriceSyncAt || "").trim().slice(0, 40) || undefined
        : base.lastPriceSyncAt,
    updatedAt: new Date().toISOString(),
  };
}

async function readFromTcpRedis(): Promise<ManagerSettings | null> {
  const client = getTcpRedisClient();
  if (!client) return null;

  try {
    const raw = await client.get(REDIS_KEY);
    if (!raw) return null;
    let parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "string") {
      parsed = JSON.parse(parsed);
    }
    if (!parsed || typeof parsed !== "object") return null;
    return sanitizeSettings(parsed as Partial<ManagerSettings>, getDefaultSettings());
  } catch (err) {
    console.warn("Falha ao ler do Redis TCP:", err);
    return null;
  }
}

async function writeToTcpRedis(settings: ManagerSettings): Promise<boolean> {
  const client = getTcpRedisClient();
  if (!client) return false;

  try {
    await client.set(REDIS_KEY, JSON.stringify(settings));
    return true;
  } catch (err) {
    console.warn("Falha ao gravar no Redis TCP:", err);
    return false;
  }
}

async function readFromRedis(): Promise<ManagerSettings | null> {
  const creds = getRedisCredentials();
  if (!creds) return null;

  try {
    const resp = await fetch(creds.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["GET", REDIS_KEY]),
      cache: "no-store",
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as { result?: string | null };
    if (!json.result) return null;

    let parsed: unknown = JSON.parse(json.result);
    // Compatibilidade caso algum registro antigo tenha sido duplamente serializado
    if (typeof parsed === "string") {
      parsed = JSON.parse(parsed);
    }
    if (!parsed || typeof parsed !== "object") return null;

    return sanitizeSettings(parsed as Partial<ManagerSettings>, getDefaultSettings());
  } catch {
    return null;
  }
}

async function writeToRedis(settings: ManagerSettings): Promise<boolean> {
  const creds = getRedisCredentials();
  if (!creds) return false;

  try {
    const resp = await fetch(creds.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["SET", REDIS_KEY, JSON.stringify(settings)]),
      cache: "no-store",
    });
    if (!resp.ok) return false;
    const json = (await resp.json()) as { error?: string };
    return !json.error;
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
  if (getTcpRedisUrl() || getRedisCredentials()) return "redis";
  if (process.env.VERCEL === "1") return "memory";
  return "file";
}

export async function getManagerSettings(forceReload = false): Promise<ManagerSettings> {
  const hasTcpRedis = Boolean(getTcpRedisUrl());
  const hasRestRedis = Boolean(getRedisCredentials());
  const hasAnyRedis = hasTcpRedis || hasRestRedis;
  const cached = globalStore.__lnstoreSettingsCache;
  // Quando Redis está ativo, sempre lê fresco da nuvem para refletir edições do /admin na hora
  if (!forceReload && !hasAnyRedis && cached && Date.now() - cached.loadedAt < 3_000) {
    return cached.data;
  }

  let loaded: ManagerSettings | null = null;
  if (hasTcpRedis) {
    loaded = await readFromTcpRedis();
  }
  if (!loaded && hasRestRedis) {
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

  if (getTcpRedisUrl()) {
    const ok = await writeToTcpRedis(merged);
    if (ok) backend = "redis";
  } else if (getRedisCredentials()) {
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

export function getPublicPaymentOptions(runtime: EffectiveStoreRuntime): PublicPaymentOptions {
  return {
    creditCardEnabled: runtime.settings.creditCardEnabled,
    mercadoPagoConfigured: isMercadoPagoConfigured(),
    maxInstallments: runtime.settings.maxInstallments,
    pixDiscountPercent: runtime.settings.pixDiscountPercent,
  };
}

function cleanSupplierImageUrl(url: string): string {
  const trimmed = (url || "").trim();
  if (!trimmed) return "/images/products/suporte-magnetico.jpg";
  if (/susercontent\.com\/file\//i.test(trimmed)) {
    return trimmed
      .replace(/@resize_[^/?#]+/i, "")
      .replace(/_tn(?=(\.[a-z]+)?($|\?))/i, "");
  }
  return trimmed;
}

export function isCustomSourceEnabled(
  fonte: CustomSupplierProduct["fonte"],
  settings: ManagerSettings
): boolean {
  if (fonte === "dhgate") return settings.enableDhgateCatalog !== false;
  if (fonte === "admitad") return settings.enableAdmitadCatalog !== false;
  if (fonte === "shopee") return settings.enableShopeeApi !== false;
  if (fonte === "aliexpress") return settings.enableAliExpressApi !== false;
  if (fonte === "banggood") return settings.enableBanggoodApi !== false;
  if (fonte === "1688") return settings.enable1688Api !== false;
  return true;
}

/**
 * Converte produtos cadastrados (Shopee / AliExpress / DHgate / Admitad / Banggood / 1688)
 * em produtos completos com precificação automática Brasil e filtro anti-adulto.
 */
export function buildCustomSupplierProducts(
  runtime: EffectiveStoreRuntime,
  options?: { ignoreSourceToggle?: boolean }
): Product[] {
  const { settings, exchangeRate } = runtime;
  const usdToBrl = exchangeRate.cotacaoEfetiva;
  const cnyToBrl = exchangeRate.cotacaoCnyEfetiva;

  return settings.customSupplierProducts
    .filter((item) => item.ativo)
    .filter((item) =>
      options?.ignoreSourceToggle ? true : isCustomSourceEnabled(item.fonte, settings)
    )
    .filter(
      (item) =>
        !isBlockedProductContent(
          [item.titulo, item.categoria, item.descricao],
          settings.blockedKeywords
        )
    )
    .map((item) => {
      const fornecedorNome =
        item.fornecedorLabel ||
        (item.fonte === "shopee"
          ? "Shopee Brasil"
          : item.fonte === "aliexpress"
            ? "AliExpress"
            : item.fonte === "admitad"
              ? "Admitad"
              : item.fonte === "dhgate"
                ? "DHgate"
                : item.fonte === "1688"
                  ? "1688.com"
                  : "Banggood");
      const resolvedUrl =
        item.fonte === "dhgate" && item.fornecedorUrl
          ? buildDhgateAffiliateUrl(item.fornecedorUrl)
          : item.fornecedorUrl
            ? buildAdmitadPartnerDeeplink(item.fornecedorUrl, {
                alibabaBase: settings.admitadAlibabaBaseUrl,
                geekbuyingBase: settings.admitadGeekbuyingBaseUrl,
              })
            : item.fornecedorUrl;

      let pricing: PricingBreakdown;
      let custoEmUsd: number;

      if (item.custoMoeda === "BRL") {
        const baseBrl = Math.max(1, item.custoOriginal);
        custoEmUsd = Math.round((baseBrl / Math.max(1, usdToBrl)) * 100) / 100;
        const precoFinal = item.modoAfiliado
          ? Math.round(baseBrl * 100) / 100
          : arredondarPsicologico(baseBrl * (1 + settings.profitMarginPercent / 100));
        pricing = {
          custoProdutoUsd: custoEmUsd,
          freteEstimadoUsd: 0,
          cotacaoUsdBrl: usdToBrl,
          baseAduaneiraBrl: baseBrl,
          impostoImportacaoBrl: 0,
          icmsBrl: 0,
          impostosTotaisBrl: 0,
          custoTotalComImpostosBrl: baseBrl,
          margemLucroPercent: item.modoAfiliado ? 0 : settings.profitMarginPercent,
          precoSugeridoBrl: precoFinal,
          precoOriginalBrl: arredondarPsicologico(precoFinal * 1.22),
        };
      } else if (item.modoAfiliado) {
        custoEmUsd =
          item.custoMoeda === "CNY"
            ? Math.round(((item.custoOriginal * cnyToBrl) / Math.max(1, usdToBrl)) * 100) / 100
            : item.custoOriginal;
        const precoDiretoBrl =
          item.custoMoeda === "CNY"
            ? Math.round(item.custoOriginal * cnyToBrl * 100) / 100
            : Math.round(item.custoOriginal * usdToBrl * 100) / 100;
        pricing = {
          custoProdutoUsd: custoEmUsd,
          freteEstimadoUsd: 0,
          cotacaoUsdBrl: usdToBrl,
          baseAduaneiraBrl: precoDiretoBrl,
          impostoImportacaoBrl: 0,
          icmsBrl: 0,
          impostosTotaisBrl: 0,
          custoTotalComImpostosBrl: precoDiretoBrl,
          margemLucroPercent: 0,
          precoSugeridoBrl: precoDiretoBrl,
          precoOriginalBrl: arredondarPsicologico(precoDiretoBrl * 1.24),
        };
      } else {
        custoEmUsd =
          item.custoMoeda === "CNY"
            ? Math.round(((item.custoOriginal * cnyToBrl) / Math.max(1, usdToBrl)) * 100) / 100
            : item.custoOriginal;

        pricing = calcularPrecoBrasil(custoEmUsd, {
          cotacaoUsdBrl: usdToBrl,
          freteEstimadoUsd: settings.estimatedShippingUsd,
          margemLucro: settings.profitMarginPercent / 100,
          icmsRate: settings.icmsRatePercent / 100,
        });
      }

      return {
        id: item.id,
        pid: item.id,
        sku: item.sku,
        titulo: item.titulo,
        categoria: item.categoria,
        descricaoCurta: item.descricao.slice(0, 160),
        descricaoCompleta: item.descricao,
        especificacoes: [
          "Curadoria verificada LNStore • Studio Laura Nascimento",
          `SKU: ${item.sku}`,
          "Preço atualizado em Reais (BRL)",
          "Compra segura • Acompanhamento pelo WhatsApp",
        ],
        imagemPrincipal: cleanSupplierImageUrl(item.imagem),
        galeria: [cleanSupplierImageUrl(item.imagem)],
        precoUsd: custoEmUsd,
        precoBrl: pricing.precoSugeridoBrl,
        precoOriginalBrl: pricing.precoOriginalBrl,
        estoqueTotal: 40,
        prazoEntrega: item.prazoEntrega,
        avaliacao: 4.9,
        totalAvaliacoes: 28,
        manualCurated: true,
        destaque: true,
        fonte: item.fonte,
        fornecedorNome,
        fornecedorUrl: resolvedUrl || undefined,
        linkAfiliado: item.modoAfiliado ? resolvedUrl || undefined : undefined,
        modoAfiliado: Boolean(item.modoAfiliado && resolvedUrl),
        custoMoeda: item.custoMoeda,
        custoOriginal: item.custoOriginal,
        pricing,
        variantes: [
          {
            id: `${item.id}-default`,
            vid: `${item.fonte.toUpperCase()}-${item.id}`,
            sku: item.sku,
            nome: "Padrão",
            imagem: cleanSupplierImageUrl(item.imagem),
            precoUsd: custoEmUsd,
            precoBrl: pricing.precoSugeridoBrl,
            estoque: 40,
            pricing,
          },
        ],
      };
    });
}
