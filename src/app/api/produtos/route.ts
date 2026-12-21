import { NextRequest, NextResponse } from "next/server";
import { searchCJProducts } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getDemoProducts } from "@/lib/demo-catalog";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";
import type { CatalogSource, Product } from "@/lib/types";

function filterAndSortProducts(
  products: Product[],
  query: string,
  categoria: string,
  sort: string
): Product[] {
  let result = [...products];

  if (categoria && categoria !== "Todas") {
    const catLower = categoria.toLowerCase();
    result = result.filter((p) => p.categoria.toLowerCase() === catLower);
  }

  if (query) {
    const q = query.toLowerCase();
    result = result.filter(
      (p) =>
        p.titulo.toLowerCase().includes(q) ||
        p.descricaoCurta.toLowerCase().includes(q) ||
        p.categoria.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
    );
  }

  switch (sort) {
    case "menor-preco":
      result.sort((a, b) => a.precoBrl - b.precoBrl);
      break;
    case "maior-preco":
      result.sort((a, b) => b.precoBrl - a.precoBrl);
      break;
    case "avaliacao":
      result.sort((a, b) => b.avaliacao - a.avaliacao);
      break;
    default:
      result.sort((a, b) => Number(Boolean(b.destaque)) - Number(Boolean(a.destaque)));
      break;
  }

  return result;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim() || "";
  const categoria = searchParams.get("categoria")?.trim() || "Todas";
  const sort = searchParams.get("sort")?.trim() || "destaques";
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const size = Math.min(40, Math.max(1, Number(searchParams.get("size") || 16)));

  const cfg = getServerConfig();
  const runtime = await getEffectiveStoreRuntime();
  let fonte: CatalogSource = "demo";
  let produtos: Product[] = [];
  let aviso: string | undefined;

  if (cfg.cjConfigured) {
    try {
      const cjProducts = await searchCJProducts({
        keyword: query || undefined,
        page,
        size,
        runtime,
      });
      if (cjProducts.length > 0) {
        produtos = cjProducts;
        fonte = "cj";
      } else {
        aviso = "Nenhum resultado na CJ para esta busca; exibindo catálogo curado local.";
      }
    } catch (error) {
      aviso =
        error instanceof Error
          ? `Fallback local ativo (${error.message})`
          : "Fallback local ativo (erro temporário na CJ API)";
    }
  }

  if (produtos.length === 0) {
    produtos = getDemoProducts(runtime);
    fonte = "demo";
  }

  const categorias = Array.from(new Set(produtos.map((p) => p.categoria))).sort();
  const filtrados = filterAndSortProducts(produtos, query, categoria, sort);

  return NextResponse.json({
    fonte,
    cjConfigurada: cfg.cjConfigured,
    aviso,
    total: filtrados.length,
    categorias,
    cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
    exchangeRate: runtime.exchangeRate,
    produtos: filtrados,
  });
}
