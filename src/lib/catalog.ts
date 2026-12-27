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
import {
  getCategoryDefinitionByName,
  normalizeToStoreCategory,
} from "./categories";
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
  categoryName?: string;
  page?: number;
  size?: number;
}): Promise<UnifiedCatalogResult> {
  const { runtime, keyword, categoryName, page = 1, size = 48 } = params;
  const cfg = getServerConfig();

  const customProducts =
    page === 1
      ? buildCustomSupplierProducts(runtime, { ignoreSourceToggle: false })
      : [];
  const combined: Product[] = [];
  const seenIds = new Set<string>();
  const fontesAtivas = new Set<CatalogSource>();
  const avisos: string[] = [];

  // 1. Produtos customizados no /admin (apenas na página 1)
  for (const prod of customProducts) {
    if (!seenIds.has(prod.id)) {
      seenIds.add(prod.id);
      const normCat = normalizeToStoreCategory(
        prod.categoria,
        prod.titulo,
        prod.descricaoCurta,
        prod.fornecedorNome
      );
      combined.push(normCat === prod.categoria ? prod : { ...prod, categoria: normCat });
      fontesAtivas.add(prod.fonte);
    }
  }

  // 2. Busca paralela em todas as bases:
  //    - Quando há busca digitada (keyword): pesquisa SEM restrições em TODAS as bases configuradas
  //    - Quando há filtro de categoria: envia palavras-chave equivalentes da categoria para todas as APIs ativas
  const cleanKeyword = keyword?.trim() || "";
  const isSearch = cleanKeyword.length > 0;
  const activeCategory =
    categoryName && categoryName !== "Todas" ? categoryName.trim() : undefined;
  const catDef =
    activeCategory && activeCategory.toLowerCase() !== "variedades & ofertas"
      ? getCategoryDefinitionByName(activeCategory)
      : undefined;
  const ptCategoryKeyword = catDef?.ptKeywords[0];
  const enCategoryKeyword = catDef?.enKeywords[0];

  const perSourceSize = Math.min(80, Math.max(24, size));
  const apiTasks: Array<Promise<{ source: CatalogSource; items: Product[]; error?: string }>> = [];

  if (isShopeeConfigured() && (isSearch || runtime.settings.enableShopeeApi)) {
    apiTasks.push(
      searchShopeeProducts({
        keyword: cleanKeyword || undefined,
        categoryName: activeCategory,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1 || isSearch,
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

  if (isAliExpressConfigured() && (isSearch || runtime.settings.enableAliExpressApi)) {
    apiTasks.push(
      searchAliExpressProducts({
        keyword: cleanKeyword || ptCategoryKeyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1 || isSearch,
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

  if (is1688Configured() && (isSearch || runtime.settings.enable1688Api)) {
    apiTasks.push(
      search1688Products({
        keyword: cleanKeyword || enCategoryKeyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1 || isSearch,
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

  if (cfg.cjConfigured && (isSearch || runtime.settings.enableCjCatalog)) {
    apiTasks.push(
      searchCJProducts({
        keyword: cleanKeyword || enCategoryKeyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1 || isSearch,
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

  if (isBanggoodConfigured() && (isSearch || runtime.settings.enableBanggoodApi)) {
    apiTasks.push(
      searchBanggoodProducts({
        keyword: cleanKeyword || enCategoryKeyword || undefined,
        page,
        size: perSourceSize,
        ignoreCurated: page > 1 || isSearch,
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
        const normCat = normalizeToStoreCategory(
          prod.categoria,
          prod.titulo,
          prod.descricaoCurta,
          prod.fornecedorNome
        );
        combined.push(normCat === prod.categoria ? prod : { ...prod, categoria: normCat });
        fontesAtivas.add(res.source);
      }
    }
  }

  // 3. Sem fallback demo: exibe apenas produtos reais cadastrados ou vindos das APIs ativas

  // 4. Regra oficial de ordenação da vitrine (sem filtros e dentro de cada categoria):
  //    1º Produtos cadastrados manualmente no /admin (mantendo a ordem do painel)
  //    2º Produtos com maior % de comissão
  //    3º Produtos mais vendidos
  if (combined.length > 1) {
    const manualOrderMap = new Map<string, number>();
    customProducts.forEach((p, idx) => manualOrderMap.set(p.id, idx));

    combined.sort((a, b) => {
      const aManualIdx = manualOrderMap.get(a.id);
      const bManualIdx = manualOrderMap.get(b.id);
      const aIsManual = aManualIdx !== undefined || Boolean(a.manualCurated);
      const bIsManual = bManualIdx !== undefined || Boolean(b.manualCurated);

      if (aIsManual && bIsManual) {
        return (aManualIdx ?? 9999) - (bManualIdx ?? 9999);
      }
      if (aIsManual) return -1;
      if (bIsManual) return 1;

      const aComm = a.comissaoEstimadaPercent ?? 0;
      const bComm = b.comissaoEstimadaPercent ?? 0;
      if (bComm !== aComm) return bComm - aComm;

      const aSales = a.vendas ?? a.totalAvaliacoes ?? 0;
      const bSales = b.vendas ?? b.totalAvaliacoes ?? 0;
      if (bSales !== aSales) return bSales - aSales;

      return b.avaliacao - a.avaliacao;
    });
  }

  const primarySource: CatalogSource = fontesAtivas.has("shopee")
    ? "shopee"
    : fontesAtivas.has("dhgate")
      ? "dhgate"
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
  const withNormalizedCategory = (prod: Product): Product => {
    const normCat = normalizeToStoreCategory(
      prod.categoria,
      prod.titulo,
      prod.descricaoCurta,
      prod.fornecedorNome
    );
    return normCat === prod.categoria ? prod : { ...prod, categoria: normCat };
  };

  // 1. Produtos customizados no /admin (permite abrir link direto de produto mesmo se fonte estiver pausada)
  const custom = buildCustomSupplierProducts(runtime, { ignoreSourceToggle: true }).find(
    (p) => p.id.toLowerCase() === normalized || p.sku.toLowerCase() === normalized
  );
  if (custom) return withNormalizedCategory(custom);

  // 2. Produto direto da Shopee Brasil API (SHP-)
  if (normalized.startsWith("shp-") && isShopeeConfigured()) {
    try {
      const prod = await getShopeeProductById(idOrSku, runtime);
      if (prod) return withNormalizedCategory(prod);
    } catch {
      // continua
    }
  }

  // 3. Produto direto da AliExpress API (ALI-)
  if (normalized.startsWith("ali-") && isAliExpressConfigured()) {
    try {
      const prod = await getAliExpressProductById(idOrSku, runtime);
      if (prod) return withNormalizedCategory(prod);
    } catch {
      // continua
    }
  }

  // 4. Produto direto da 1688 API (1688-)
  if (normalized.startsWith("1688-") && is1688Configured()) {
    try {
      const prod1688 = await get1688ProductById(idOrSku, runtime);
      if (prod1688) return withNormalizedCategory(prod1688);
    } catch {
      // continua
    }
  }

  // 5. Produto direto da Banggood API (BG-)
  if (normalized.startsWith("bg-") && isBanggoodConfigured()) {
    try {
      const prodBg = await getBanggoodProductById(idOrSku, runtime);
      if (prodBg) return withNormalizedCategory(prodBg);
    } catch {
      // continua
    }
  }

  // 6. Produto real na CJ Dropshipping (se configurado)
  const cfg = getServerConfig();
  if (cfg.cjConfigured) {
    try {
      const cjProd = await getCJProductById(idOrSku, runtime);
      if (cjProd) {
        return withNormalizedCategory({ ...cjProd, fornecedorNome: "CJ Dropshipping" });
      }
    } catch {
      return null;
    }
  }

  return null;
}
