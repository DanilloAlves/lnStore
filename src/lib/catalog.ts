import {
  get1688ProductById,
  is1688Configured,
  search1688Products,
} from "./1688-client";
import {
  getAliExpressProductById,
  isAliExpressConfigured,
  searchAliExpressProducts,
} from "./aliexpress-client";
import {
  getBanggoodProductById,
  isBanggoodConfigured,
  searchBanggoodProducts,
} from "./banggood-client";
import { getCJProductById, searchCJProducts } from "./cj-client";
import { getServerConfig } from "./config";
import {
  getShopeeProductById,
  isShopeeConfigured,
  searchShopeeProducts,
} from "./shopee-client";
import {
  buildCustomSupplierProducts,
  type EffectiveStoreRuntime,
} from "./store-settings";
import type { CatalogSource, Product } from "./types";

export interface UnifiedCatalogResult {
  produtos: Product[];
  fonte: CatalogSource;
  fontesAtivas: CatalogSource[];
  aviso?: string;
}

export async function getUnifiedCatalog(params: {
  runtime: EffectiveStoreRuntime;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<UnifiedCatalogResult> {
  const { runtime, keyword, page = 1, size = 24 } = params;
  const cfg = getServerConfig();

  const customProducts = page === 1 ? buildCustomSupplierProducts(runtime) : [];
  const combined: Product[] = [];
  const seenIds = new Set<string>();
  const fontesAtivas = new Set<CatalogSource>();
  const avisos: string[] = [];

  // 1. Produtos customizados no /admin (apenas na página 1)
  for (const prod of customProducts) {
    if (!seenIds.has(prod.id)) {
      seenIds.add(prod.id);
      combined.push(prod);
      fontesAtivas.add(prod.fonte);
    }
  }

  // 2. Busca paralela em todas as APIs configuradas e ativas
  const perSourceSize = Math.min(36, Math.max(16, size));
  const apiTasks: Array<Promise<{ source: CatalogSource; items: Product[]; error?: string }>> = [];

  if (isShopeeConfigured() && runtime.settings.enableShopeeApi) {
    apiTasks.push(
      searchShopeeProducts({
        keyword: keyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1,
        runtime,
      })
        .then((items) => ({ source: "shopee" as const, items }))
        .catch((err) => ({
          source: "shopee" as const,
          items: [],
          error:
            err instanceof Error
              ? `Shopee API indisponível (${err.message})`
              : "Shopee API temporariamente indisponível",
        }))
    );
  }

  if (isAliExpressConfigured() && runtime.settings.enableAliExpressApi) {
    apiTasks.push(
      searchAliExpressProducts({
        keyword: keyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1,
        runtime,
      })
        .then((items) => ({ source: "aliexpress" as const, items }))
        .catch((err) => ({
          source: "aliexpress" as const,
          items: [],
          error:
            err instanceof Error
              ? `AliExpress API indisponível (${err.message})`
              : "AliExpress API temporariamente indisponível",
        }))
    );
  }

  if (is1688Configured() && runtime.settings.enable1688Api) {
    apiTasks.push(
      search1688Products({
        keyword: keyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1,
        runtime,
      })
        .then((items) => ({ source: "1688" as const, items }))
        .catch((err) => ({
          source: "1688" as const,
          items: [],
          error:
            err instanceof Error
              ? `1688 API indisponível (${err.message})`
              : "1688 API temporariamente indisponível",
        }))
    );
  }

  if (cfg.cjConfigured && runtime.settings.enableCjCatalog) {
    apiTasks.push(
      searchCJProducts({
        keyword: keyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1,
        runtime,
      })
        .then((items) => ({
          source: "cj" as const,
          items: items.map((p) => ({ ...p, fornecedorNome: "CJ Dropshipping" })),
        }))
        .catch((err) => ({
          source: "cj" as const,
          items: [],
          error:
            err instanceof Error
              ? `CJ API indisponível (${err.message})`
              : "CJ API temporariamente indisponível",
        }))
    );
  }

  if (isBanggoodConfigured() && runtime.settings.enableBanggoodApi) {
    apiTasks.push(
      searchBanggoodProducts({
        keyword: keyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1,
        runtime,
      })
        .then((items) => ({ source: "banggood" as const, items }))
        .catch((err) => ({
          source: "banggood" as const,
          items: [],
          error:
            err instanceof Error
              ? `Banggood API indisponível (${err.message})`
              : "Banggood API temporariamente indisponível",
        }))
    );
  }

  const settled = await Promise.all(apiTasks);
  for (const res of settled) {
    if (res.error) avisos.push(res.error);
    for (const prod of res.items) {
      if (!seenIds.has(prod.id)) {
        seenIds.add(prod.id);
        combined.push(prod);
        fontesAtivas.add(res.source);
      }
    }
  }

  // 3. Sem fallback demo: exibe apenas produtos reais cadastrados ou vindos das APIs ativas

  // 4. Produtos cadastrados manualmente no /admin SEMPRE ficam nas primeiras posições!
  // Em seguida vêm os produtos curados via API e, por fim, os produtos automáticos das APIs.
  if (combined.length > 1) {
    const manualOrderMap = new Map<string, number>();
    customProducts.forEach((p, idx) => manualOrderMap.set(p.id, idx));

    const curatedApiSet = new Set([
      ...runtime.settings.cjCuratedPids,
      ...runtime.settings.curatedShopeeIds,
      ...runtime.settings.curatedAliExpressIds,
      ...runtime.settings.curated1688Ids,
      ...runtime.settings.curatedBanggoodIds,
    ]);

    combined.sort((a, b) => {
      const aManualIdx = manualOrderMap.get(a.id);
      const bManualIdx = manualOrderMap.get(b.id);
      const aIsManual = aManualIdx !== undefined;
      const bIsManual = bManualIdx !== undefined;

      if (aIsManual && bIsManual) return aManualIdx - bManualIdx;
      if (aIsManual) return -1;
      if (bIsManual) return 1;

      const aCurated = curatedApiSet.has(a.pid) || curatedApiSet.has(a.id) ? 0 : 1;
      const bCurated = curatedApiSet.has(b.pid) || curatedApiSet.has(b.id) ? 0 : 1;
      if (aCurated !== bCurated) return aCurated - bCurated;

      if (runtime.settings.prioritizeChinaLowCost) {
        return a.precoBrl - b.precoBrl;
      }
      return 0;
    });
  }

  const primarySource: CatalogSource = fontesAtivas.has("shopee")
    ? "shopee"
    : fontesAtivas.has("aliexpress")
      ? "aliexpress"
      : fontesAtivas.has("admitad")
        ? "admitad"
        : fontesAtivas.has("1688")
          ? "1688"
          : fontesAtivas.has("cj")
            ? "cj"
            : fontesAtivas.has("banggood")
              ? "banggood"
              : "demo";

  return {
    produtos: combined,
    fonte: primarySource,
    fontesAtivas: Array.from(fontesAtivas),
    aviso: avisos.length > 0 ? avisos.join(" • ") : undefined,
  };
}

export async function getUnifiedProductById(
  idOrSku: string,
  runtime: EffectiveStoreRuntime
): Promise<Product | null> {
  const normalized = idOrSku.toLowerCase();

  // 1. Produtos customizados no /admin
  const custom = buildCustomSupplierProducts(runtime).find(
    (p) => p.id.toLowerCase() === normalized || p.sku.toLowerCase() === normalized
  );
  if (custom) return custom;

  // 2. Produto direto da Shopee Brasil API (SHP-)
  if (normalized.startsWith("shp-") && isShopeeConfigured()) {
    try {
      const prod = await getShopeeProductById(idOrSku, runtime);
      if (prod) return prod;
    } catch {
      // continua
    }
  }

  // 3. Produto direto da AliExpress API (ALI-)
  if (normalized.startsWith("ali-") && isAliExpressConfigured()) {
    try {
      const prod = await getAliExpressProductById(idOrSku, runtime);
      if (prod) return prod;
    } catch {
      // continua
    }
  }

  // 4. Produto direto da 1688 API (1688-)
  if (normalized.startsWith("1688-") && is1688Configured()) {
    try {
      const prod1688 = await get1688ProductById(idOrSku, runtime);
      if (prod1688) return prod1688;
    } catch {
      // continua
    }
  }

  // 5. Produto direto da Banggood API (BG-)
  if (normalized.startsWith("bg-") && isBanggoodConfigured()) {
    try {
      const prodBg = await getBanggoodProductById(idOrSku, runtime);
      if (prodBg) return prodBg;
    } catch {
      // continua
    }
  }

  // 6. Produto real na CJ Dropshipping (se catálogo CJ estiver ativo)
  const cfg = getServerConfig();
  if (cfg.cjConfigured && runtime.settings.enableCjCatalog) {
    try {
      const cjProd = await getCJProductById(idOrSku, runtime);
      if (cjProd) return { ...cjProd, fornecedorNome: "CJ Dropshipping" };
    } catch {
      return null;
    }
  }

  return null;
}
