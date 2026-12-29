import { NextRequest, NextResponse } from "next/server";
import { getUnifiedCatalog } from "@/lib/catalog";
import { getServerConfig } from "@/lib/config";
import { isBlockedProductContent } from "@/lib/content-filter";
import {
  matchesDeliveryFilter,
  type DeliveryFilterKey,
} from "@/lib/shipping-meta";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";
import type { Product } from "@/lib/types";

function normalizeSearchText(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesSearchTokens(product: Product, query: string): boolean {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return true;
  const tokens = normQuery.split(" ").filter((t) => t.length >= 2);
  if (tokens.length === 0) return true;

  const haystack = normalizeSearchText(
    `${product.titulo} ${product.descricaoCurta} ${product.categoria} ${product.sku} ${product.fornecedorNome || ""}`
  );
  return tokens.every((token) => haystack.includes(token));
}

function filterAndSortProducts(
  products: Product[],
  query: string,
  categoria: string,
  origem: string,
  prazo: DeliveryFilterKey,
  sort: string
): Product[] {
  let result = [...products];

  if (categoria && categoria !== "Todas") {
    const catLower = categoria.toLowerCase();
    result = result.filter((p) => p.categoria.toLowerCase() === catLower);
  }

  if (origem === "nacional" || origem === "internacional") {
    result = result.filter((p) => p.origemEnvio === origem);
  }

  if (prazo && prazo !== "todos") {
    result = result.filter((p) => matchesDeliveryFilter(p, prazo));
  }

  if (query) {
    // Na busca livre, os produtos das APIs já vieram pesquisados diretamente nas bases
    // dos fornecedores sem restrição; filtramos por tokens sem acento apenas os manuais
    // (pois todos os manuais entram na página 1).
    result = result.filter((p) =>
      p.manualCurated ? matchesSearchTokens(p, query) : true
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
    case "entrega-rapida":
      result.sort(
        (a, b) =>
          (a.prazoMaxDias ?? 25) - (b.prazoMaxDias ?? 25) ||
          (a.prazoMinDias ?? 12) - (b.prazoMinDias ?? 12) ||
          a.precoBrl - b.precoBrl
      );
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
  const origem = searchParams.get("origem")?.trim().toLowerCase() || "todos";
  const prazoRaw = searchParams.get("prazo")?.trim().toLowerCase() || "todos";
  const prazo: DeliveryFilterKey =
    prazoRaw === "ate-10" ||
    prazoRaw === "ate-15" ||
    prazoRaw === "ate-20" ||
    prazoRaw === "acima-20"
      ? prazoRaw
      : "todos";
  const sort = searchParams.get("sort")?.trim() || "destaques";
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const size = Math.min(80, Math.max(1, Number(searchParams.get("size") || 48)));

  const cfg = getServerConfig();
  const runtime = await getEffectiveStoreRuntime();

  // Única restrição permanente na busca: bloqueio de conteúdo sexual/adulto
  if (query && isBlockedProductContent([query], runtime.settings.blockedKeywords)) {
    return NextResponse.json({
      fonte: "shopee",
      fontesAtivas: [],
      cjConfigurada: cfg.cjConfigured,
      total: 0,
      totalCatalogo: 0,
      categorias: [],
      categoriaContagens: {},
      cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
      exchangeRate: runtime.exchangeRate,
      paymentOptions: getPublicPaymentOptions(runtime),
      produtos: [],
    });
  }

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
  const filtrados = filterAndSortProducts(
    catalog.produtos,
    query,
    categoria,
    origem,
    prazo,
    sort
  );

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
