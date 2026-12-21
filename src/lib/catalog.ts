import { isBanggoodConfigured, searchBanggoodProducts } from "./banggood-client";
import { getCJProductById, searchCJProducts } from "./cj-client";
import { getServerConfig } from "./config";
import { getPresetById } from "./content-filter";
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
  const { runtime, keyword, page = 1, size = 16 } = params;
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

  // 2. Produtos da CJ Dropshipping (se configurada)
  if (cfg.cjConfigured) {
    try {
      const cjProducts = await searchCJProducts({
        keyword: keyword || undefined,
        page,
        size,
        runtime,
      });
      for (const prod of cjProducts) {
        if (!seenIds.has(prod.id)) {
          seenIds.add(prod.id);
          combined.push({ ...prod, fornecedorNome: "CJ Dropshipping" });
          fontesAtivas.add("cj");
        }
      }
    } catch (err) {
      avisos.push(
        err instanceof Error
          ? `CJ API indisponível (${err.message})`
          : "CJ API temporariamente indisponível"
      );
    }
  }

  // 3. Produtos da Banggood API (se configurada e ativada no /admin)
  if (isBanggoodConfigured() && runtime.settings.enableBanggoodApi) {
    try {
      const bgKeyword =
        keyword?.trim() ||
        getPresetById(runtime.settings.priorityCategories[0] || "")?.cjKeywords[0] ||
        runtime.settings.cjDefaultKeyword ||
        "car organizer";

      const bgProducts = await searchBanggoodProducts({
        keyword: bgKeyword,
        page,
        size: 8,
        runtime,
      });

      for (const prod of bgProducts) {
        if (!seenIds.has(prod.id)) {
          seenIds.add(prod.id);
          combined.push(prod);
          fontesAtivas.add("banggood");
        }
      }
    } catch (err) {
      avisos.push(
        err instanceof Error
          ? `Banggood API indisponível (${err.message})`
          : "Banggood API temporariamente indisponível"
      );
    }
  }

  // 4. Fallback para catálogo demo local se ainda não houver produtos reais carregados
  if (combined.length === 0) {
    const demo = getDemoProducts(runtime);
    combined.push(...demo);
    fontesAtivas.add("demo");
  }

  // Prioriza produtos de baixo custo da China (1688.com -> CJ CN -> Banggood -> demo)
  if (runtime.settings.prioritizeChinaLowCost && combined.length > 1) {
    const sourceRank: Record<CatalogSource, number> = {
      "1688": 0,
      cj: 1,
      banggood: 2,
      demo: 3,
    };
    const curatedSet = new Set(runtime.settings.cjCuratedPids);
    combined.sort((a, b) => {
      const aCurated = curatedSet.has(a.pid) ? 0 : 1;
      const bCurated = curatedSet.has(b.pid) ? 0 : 1;
      if (aCurated !== bCurated) return aCurated - bCurated;

      const rankDiff = sourceRank[a.fonte] - sourceRank[b.fonte];
      if (rankDiff !== 0) return rankDiff;

      return a.precoUsd - b.precoUsd;
    });
  }

  const primarySource: CatalogSource = fontesAtivas.has("cj")
    ? "cj"
    : fontesAtivas.has("banggood")
      ? "banggood"
      : fontesAtivas.has("1688")
        ? "1688"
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

  // 1. Produtos Banggood / 1688 cadastrados pelo gestor
  const custom = buildCustomSupplierProducts(runtime).find(
    (p) =>
      p.id.toLowerCase() === normalized ||
      p.sku.toLowerCase() === normalized
  );
  if (custom) return custom;

  // 2. Produtos demo locais
  const demo = getDemoProductById(idOrSku, runtime);
  if (demo) return demo;

  // 3. Produto real na CJ Dropshipping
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
