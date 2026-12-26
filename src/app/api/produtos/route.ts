import { NextRequest, NextResponse } from "next/server";
import { getUnifiedCatalog } from "@/lib/catalog";
import { getServerConfig } from "@/lib/config";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";
import type { Product } from "@/lib/types";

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
        p.sku.toLowerCase().includes(q) ||
        (p.fornecedorNome || "").toLowerCase().includes(q)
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
  const size = Math.min(80, Math.max(1, Number(searchParams.get("size") || 48)));

  const cfg = getServerConfig();
  const runtime = await getEffectiveStoreRuntime();
  const catalog = await getUnifiedCatalog({
    runtime,
    keyword: query || undefined,
    categoryName: categoria !== "Todas" ? categoria : undefined,
    page,
    size,
  });

  const categoriaContagens: Record<string, number> = {};
  for (const p of catalog.produtos) {
    categoriaContagens[p.categoria] = (categoriaContagens[p.categoria] || 0) + 1;
  }
  const categorias = Object.keys(categoriaContagens).sort((a, b) =>
    a.localeCompare(b, "pt-BR")
  );
  const filtrados = filterAndSortProducts(catalog.produtos, query, categoria, sort);

  return NextResponse.json({
    fonte: catalog.fonte,
    fontesAtivas: catalog.fontesAtivas,
    cjConfigurada: cfg.cjConfigured,
    aviso: catalog.aviso,
    total: filtrados.length,
    totalCatalogo: catalog.produtos.length,
    categorias,
    categoriaContagens,
    cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
    exchangeRate: runtime.exchangeRate,
    paymentOptions: getPublicPaymentOptions(runtime),
    produtos: filtrados,
  });
}
