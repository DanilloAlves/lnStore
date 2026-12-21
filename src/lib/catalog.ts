import {
  get1688ProductById,
  is1688Configured,
  search1688Products,
} from "./1688-client";
import {
  getBanggoodProductById,
  isBanggoodConfigured,
  searchBanggoodProducts,
} from "./banggood-client";
import { getCJProductById, searchCJProducts } from "./cj-client";
import { getServerConfig } from "./config";
import { getDemoProductById, getDemoProducts } from "./demo-catalog";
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
  const { runtime, keyword, page = 1, size = 18 } = params;
  const cfg = getServerConfig();

  const customProducts = buildCustomSupplierProducts(runtime);
  const combined: Product[] = [];
  const seenIds = new Set<string>();
  const fontesAtivas = new Set<CatalogSource>();
  const avisos: string[] = [];

  // 1. Produtos Banggood / 1688 cadastrados pelo gestor no /admin
  for (const prod of customProducts) {
    if (!seenIds.has(prod.id)) {
      seenIds.add(prod.id);
      combined.push(prod);
      fontesAtivas.add(prod.fonte);
    }
  }

  // 2. Busca paralela nas APIs ativas (1688.com, CJ Dropshipping, Banggood)
  const apiTasks: Array<Promise<{ source: CatalogSource; items: Product[]; error?: string }>> = [];

  if (is1688Configured() && runtime.settings.enable1688Api) {
    apiTasks.push(
      search1688Products({
        keyword: keyword || undefined,
        page,
        size: 10,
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

  if (cfg.cjConfigured) {
    apiTasks.push(
      searchCJProducts({
        keyword: keyword || undefined,
        page,
        size: 12,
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
        size: 10,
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

  // 3. Fallback para catálogo demo local se ainda não houver produtos reais carregados
  if (combined.length === 0) {
    const demo = getDemoProducts(runtime);
    combined.push(...demo);
    fontesAtivas.add("demo");
  }

  // 4. Prioriza produtos chineses de baixo custo (PIDs curados -> 1688.com -> CJ CN -> Banggood CN)
  if (runtime.settings.prioritizeChinaLowCost && combined.length > 1) {
    const sourceRank: Record<CatalogSource, number> = {
      "1688": 0,
      cj: 1,
      banggood: 2,
      demo: 3,
    };
    const curatedSet = new Set([
      ...runtime.settings.cjCuratedPids,
      ...runtime.settings.curated1688Ids,
      ...runtime.settings.curatedBanggoodIds,
    ]);
    combined.sort((a, b) => {
      const aCurated = curatedSet.has(a.pid) || curatedSet.has(a.id) ? 0 : 1;
      const bCurated = curatedSet.has(b.pid) || curatedSet.has(b.id) ? 0 : 1;
      if (aCurated !== bCurated) return aCurated - bCurated;

      const rankDiff = sourceRank[a.fonte] - sourceRank[b.fonte];
      if (rankDiff !== 0) return rankDiff;

      return a.precoUsd - b.precoUsd;
    });
  }

  const primarySource: CatalogSource = fontesAtivas.has("1688")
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

  // 2. Produto direto da 1688 API (prefixo 1688-)
  if (normalized.startsWith("1688-") && is1688Configured()) {
    try {
      const prod1688 = await get1688ProductById(idOrSku, runtime);
      if (prod1688) return prod1688;
    } catch {
      // continua para outros fornecedores
    }
  }

  // 3. Produto direto da Banggood API (prefixo BG-)
  if (normalized.startsWith("bg-") && isBanggoodConfigured()) {
    try {
      const prodBg = await getBanggoodProductById(idOrSku, runtime);
      if (prodBg) return prodBg;
    } catch {
      // continua para outros fornecedores
    }
  }

  // 4. Produtos demo locais
  const demo = getDemoProductById(idOrSku, runtime);
  if (demo) return demo;

  // 5. Produto real na CJ Dropshipping
  const cfg = getServerConfig();
  if (cfg.cjConfigured) {
    try {
      const cjProd = await getCJProductById(idOrSku, runtime);
      if (cjProd) return { ...cjProd, fornecedorNome: "CJ Dropshipping" };
    } catch {
      return null;
    }
  }

  return null;
}
