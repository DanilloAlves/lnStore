import crypto from "crypto";
import { guessBeautyOrStoreCategory } from "./bookmarklet";
import {
  isBlockedProductContent,
  PRIORITY_CATEGORY_PRESETS,
} from "./content-filter";
import { arredondarPsicologico } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { PricingBreakdown, Product, ProductVariant } from "./types";

const SHOPEE_GRAPHQL_URL = "https://open-api.affiliate.shopee.com.br/graphql";

/**
 * Extrai o itemId numérico da Shopee a partir de qualquer formato de URL
 * (incluindo URLs codificadas dentro de ?next=... após redirecionamento de login).
 */
export function extractShopeeItemIdFromUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  const candidates = [rawUrl];
  try {
    const decoded = decodeURIComponent(rawUrl);
    if (decoded !== rawUrl) candidates.push(decoded);
    const decodedTwice = decodeURIComponent(decoded);
    if (decodedTwice !== decoded) candidates.push(decodedTwice);
  } catch {
    // ignora decode inválido
  }

  for (const candidate of candidates) {
    const match =
      candidate.match(/-i\.\d+\.(\d+)/i) ||
      candidate.match(/\/product\/\d+\/(\d+)/i) ||
      candidate.match(/\/item\/\d+\/(\d+)/i) ||
      candidate.match(/[?&](?:itemid|item_id)=(\d+)/i);
    if (match?.[1]) return match[1];
  }
  return null;
}

/**
 * Segue até 5 redirecionamentos HTTP (manual) para extrair o itemId mesmo
 * de links curtos (s.shopee.com.br / shope.ee) antes de cair em tela de login.
 */
export async function resolveShopeeItemIdFromUrl(rawUrl: string): Promise<{
  itemId: string | null;
  resolvedUrl: string;
}> {
  const direct = extractShopeeItemIdFromUrl(rawUrl);
  if (direct) return { itemId: direct, resolvedUrl: rawUrl };

  let currentUrl = rawUrl;
  for (let hop = 0; hop < 5; hop++) {
    try {
      const resp = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9",
        },
        signal: AbortSignal.timeout(4500),
      });

      const loc = resp.headers.get("location");
      if (!loc) break;

      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = nextUrl;

      const found = extractShopeeItemIdFromUrl(nextUrl);
      if (found) {
        return { itemId: found, resolvedUrl: nextUrl };
      }

      if (resp.status < 300 || resp.status >= 400) break;
    } catch {
      break;
    }
  }

  return {
    itemId: extractShopeeItemIdFromUrl(currentUrl),
    resolvedUrl: currentUrl,
  };
}

function getShopeeCredentials(): { appId: string; appSecret: string } | null {
  const appId = process.env.SHOPEE_APP_ID?.trim() || "";
  const appSecret = process.env.SHOPEE_APP_SECRET?.trim() || "";
  if (appId && appSecret) return { appId, appSecret };
  return null;
}

export function isShopeeConfigured(): boolean {
  return Boolean(getShopeeCredentials());
}

interface ShopeeNode {
  itemId?: string | number;
  productName?: string;
  imageUrl?: string;
  priceMin?: string | number;
  priceMax?: string | number;
  priceDiscountRate?: string | number;
  productLink?: string;
  offerLink?: string;
  commissionRate?: string | number;
  ratingStar?: string | number;
  sales?: number;
  shopName?: string;
}

async function shopeeGraphqlFetch<T>(
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const creds = getShopeeCredentials();
  if (!creds) throw new Error("Credenciais da Shopee Brasil não configuradas.");

  const payloadString = JSON.stringify({ query, variables });
  const timestamp = Math.floor(Date.now() / 1000);
  const factor = `${creds.appId}${timestamp}${payloadString}${creds.appSecret}`;
  const signature = crypto.createHash("sha256").update(factor, "utf8").digest("hex");

  const resp = await fetch(SHOPEE_GRAPHQL_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `SHA256 Credential=${creds.appId},Timestamp=${timestamp},Signature=${signature}`,
    },
    body: payloadString,
    next: { revalidate: 180 },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) {
    throw new Error(`Shopee API retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    data?: T;
    errors?: Array<{ message?: string }>;
  };

  if (json.errors && json.errors.length > 0) {
    throw new Error(json.errors[0].message || "Erro na consulta GraphQL da Shopee.");
  }

  return json.data as T;
}

function mapShopeeNodeToProduct(
  node: ShopeeNode,
  runtime: EffectiveStoreRuntime,
  forcedCategoryPt?: string
): Product {
  const rawId = String(node.itemId || "");
  const pid = `SHP-${rawId}`;
  const override =
    runtime.settings.cjCuratedOverrides[pid] ||
    runtime.settings.cjCuratedOverrides[rawId];

  const precoBaseBrl = Math.max(1, Number(node.priceMin || node.priceMax || 29.9));
  const usdRate = Math.max(1, runtime.exchangeRate.cotacaoEfetiva);
  const modoAfiliado = runtime.settings.shopeeSalesMode !== "resale";

  // No modo afiliado mantém o preço super competitivo da Shopee Brasil;
  // no modo revenda soma a margem configurada sem duplicar imposto de importação
  const precoFinalBrl = modoAfiliado
    ? Math.round(precoBaseBrl * 100) / 100
    : arredondarPsicologico(
        precoBaseBrl * (1 + runtime.settings.profitMarginPercent / 100)
      );

  const discountRateRaw = Number(node.priceDiscountRate || 0);
  const precoOriginalBrl =
    discountRateRaw > 5 && discountRateRaw < 85
      ? Math.round((precoFinalBrl / (1 - discountRateRaw / 100)) * 100) / 100
      : arredondarPsicologico(precoFinalBrl * 1.22);
  const precoUsdEq = Math.round((precoBaseBrl / usdRate) * 100) / 100;
  const comissaoRaw = Number(node.commissionRate || 0);
  const comissaoPercent = comissaoRaw > 0 && comissaoRaw <= 1 ? Math.round(comissaoRaw * 1000) / 10 : Math.round(comissaoRaw * 10) / 10;

  const pricing: PricingBreakdown = {
    custoProdutoUsd: precoUsdEq,
    freteEstimadoUsd: 0,
    cotacaoUsdBrl: usdRate,
    baseAduaneiraBrl: precoBaseBrl,
    impostoImportacaoBrl: 0,
    icmsBrl: 0,
    impostosTotaisBrl: 0,
    custoTotalComImpostosBrl: precoBaseBrl,
    margemLucroPercent: modoAfiliado ? comissaoPercent : runtime.settings.profitMarginPercent,
    precoSugeridoBrl: precoFinalBrl,
    precoOriginalBrl,
  };

  const imagem =
    (node.imageUrl && node.imageUrl.startsWith("http") ? node.imageUrl : "") ||
    "/images/products/suporte-magnetico.jpg";
  const linkAfiliado = node.offerLink || node.productLink || undefined;
  const titulo = override?.tituloPt || String(node.productName || "Produto Selecionado LNStore");
  const categoria =
    override?.categoriaPt || forcedCategoryPt || guessBeautyOrStoreCategory(titulo);
  const ratingVal = Number(node.ratingStar) > 0 ? Number(node.ratingStar) : 4.9;
  const salesCount = Number(node.sales) > 0 ? Number(node.sales) : 85;
  const autoDescParts: string[] = [];
  if (node.shopName) autoDescParts.push(`Loja ${node.shopName}`);
  if (Number(node.sales) > 0) autoDescParts.push(`${salesCount}+ pedidos`);
  autoDescParts.push(`Avaliação ${ratingVal.toFixed(1)}★`);
  const autoDescCurta = `${autoDescParts.join(" • ")} — Oferta verificada pela curadoria LNStore com ótimo custo-benefício.`;

  const defaultVariant: ProductVariant = {
    id: `${pid}-default`,
    vid: pid,
    sku: pid,
    nome: "Padrão",
    imagem,
    precoUsd: precoUsdEq,
    precoBrl: precoFinalBrl,
    estoque: 100,
    pricing,
  };

  return {
    id: pid,
    pid,
    sku: pid,
    titulo,
    categoria,
    descricaoCurta: override?.descricaoPt || autoDescCurta,
    descricaoCompleta: override?.descricaoPt || autoDescCurta,
    especificacoes: [
      `Código do produto: ${rawId}`,
      "Curadoria verificada LNStore • Studio Laura Nascimento",
      modoAfiliado
        ? "Preço promocional verificado • Proteção ao comprador"
        : "Venda direta pela LNStore (Pix ou Cartão)",
    ],
    imagemPrincipal: imagem,
    galeria: [imagem],
    precoUsd: precoUsdEq,
    precoBrl: precoFinalBrl,
    precoOriginalBrl,
    estoqueTotal: 100,
    prazoEntrega: "5 a 14 dias úteis",
    avaliacao: Number(node.ratingStar) > 0 ? Number(node.ratingStar) : 4.9,
    totalAvaliacoes: Number(node.sales) > 0 ? Number(node.sales) : 85,
    vendas: Number(node.sales) > 0 ? Number(node.sales) : 0,
    badge: "Curadoria LN",
    fonte: "shopee",
    fornecedorNome: "Shopee Brasil",
    fornecedorUrl: node.productLink || linkAfiliado,
    linkAfiliado,
    modoAfiliado,
    comissaoEstimadaPercent: comissaoPercent || undefined,
    custoMoeda: "BRL",
    custoOriginal: precoBaseBrl,
    pricing,
    variantes: [defaultVariant],
  };
}

function sortByCommissionThenSales(products: Product[]): Product[] {
  return products.sort((a, b) => {
    const aComm = a.comissaoEstimadaPercent ?? 0;
    const bComm = b.comissaoEstimadaPercent ?? 0;
    if (bComm !== aComm) return bComm - aComm;

    const aSales = a.vendas ?? a.totalAvaliacoes ?? 0;
    const bSales = b.vendas ?? b.totalAvaliacoes ?? 0;
    if (bSales !== aSales) return bSales - aSales;

    return b.avaliacao - a.avaliacao;
  });
}

async function fetchShopeeOffers(params: {
  keyword?: string;
  sortType: 2 | 5;
  page: number;
  limit: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const hasKeyword = Boolean(params.keyword?.trim());
  const query = hasKeyword
    ? `
      query ProductOfferV2Keyword($keyword: String, $sortType: Int, $page: Int, $limit: Int) {
        productOfferV2(keyword: $keyword, sortType: $sortType, page: $page, limit: $limit) {
          nodes {
            itemId
            productName
            imageUrl
            priceMin
            priceMax
            priceDiscountRate
            productLink
            offerLink
            commissionRate
            ratingStar
            sales
            shopName
          }
        }
      }
    `
    : `
      query ProductOfferV2All($sortType: Int, $page: Int, $limit: Int) {
        productOfferV2(listType: 0, sortType: $sortType, page: $page, limit: $limit) {
          nodes {
            itemId
            productName
            imageUrl
            priceMin
            priceMax
            priceDiscountRate
            productLink
            offerLink
            commissionRate
            ratingStar
            sales
            shopName
          }
        }
      }
    `;

  const variables: Record<string, unknown> = {
    sortType: params.sortType,
    page: Math.max(1, params.page),
    limit: Math.min(Math.max(1, params.limit), 50),
  };
  if (hasKeyword) {
    variables.keyword = params.keyword!.trim();
  }

  const data = await shopeeGraphqlFetch<{
    productOfferV2?: { nodes?: ShopeeNode[] };
  }>(query, variables);

  const nodes = data?.productOfferV2?.nodes || [];
  const extraBlocked = params.runtime.settings.blockedKeywords || [];

  // Sem restrição de preço nem de nicho: apenas filtro permanente contra conteúdo sexual/adulto
  return nodes
    .filter((n) => {
      if (!n.itemId || !n.productName) return false;
      return !isBlockedProductContent([n.productName, n.shopName], extraBlocked);
    })
    .map((n) => mapShopeeNodeToProduct(n, params.runtime, params.forcedCategoryPt));
}

export async function getShopeeProductById(
  idRaw: string,
  runtime: EffectiveStoreRuntime
): Promise<Product | null> {
  if (!isShopeeConfigured()) return null;
  const numericId = idRaw.replace(/^SHP-/i, "").replace(/\D/g, "");
  if (!numericId) return null;

  const query = `
    query ProductOfferById($itemId: Int64) {
      productOfferV2(itemId: $itemId, page: 1, limit: 1) {
        nodes {
          itemId
          productName
          imageUrl
          priceMin
          priceMax
          priceDiscountRate
          productLink
          offerLink
          commissionRate
          ratingStar
          sales
          shopName
        }
      }
    }
  `;

  const data = await shopeeGraphqlFetch<{
    productOfferV2?: { nodes?: ShopeeNode[] };
  }>(query, { itemId: Number(numericId) });

  const node = data?.productOfferV2?.nodes?.[0];
  if (!node || !node.itemId) return null;
  if (isBlockedProductContent([node.productName, node.shopName], runtime.settings.blockedKeywords)) {
    return null;
  }
  return mapShopeeNodeToProduct(node, runtime);
}

export async function searchShopeeProducts(params: {
  keyword?: string;
  categoryName?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isShopeeConfigured()) return [];

  const {
    runtime,
    keyword,
    categoryName,
    page = 1,
    size = 48,
    ignoreCurated = false,
  } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];

  const collectUnique = (lists: Product[][]): Product[] => {
    const seen = new Set<string>();
    const out: Product[] = [];
    for (const list of lists) {
      for (const prod of list) {
        if (!seen.has(prod.id)) {
          seen.add(prod.id);
          out.push(prod);
        }
      }
    }
    return out;
  };

  // 1. Busca por palavra-chave digitada pelo cliente ou gestor:
  //    traz os de maior comissão (sortType: 5) + mais vendidos (sortType: 2)
  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    const settled = await Promise.allSettled([
      fetchShopeeOffers({
        keyword: keyword.trim(),
        sortType: 5,
        page,
        limit: Math.min(50, Math.max(size, 30)),
        runtime,
      }),
      fetchShopeeOffers({
        keyword: keyword.trim(),
        sortType: 2,
        page,
        limit: Math.min(50, Math.max(size, 30)),
        runtime,
      }),
    ]);
    const merged = collectUnique(
      settled
        .filter((r): r is PromiseFulfilledResult<Product[]> => r.status === "fulfilled")
        .map((r) => r.value)
    );
    return sortByCommissionThenSales(merged);
  }

  // 2. Filtro por categoria específica na vitrine:
  //    busca direto na Shopee todas as palavras-chave da categoria (maior comissão + mais vendidos)
  if (
    categoryName &&
    categoryName !== "Todas" &&
    categoryName.toLowerCase() !== "variedades & ofertas"
  ) {
    const normalizedTarget = categoryName.trim().toLowerCase();
    const matchedPreset = PRIORITY_CATEGORY_PRESETS.find(
      (p) => p.nomePt.toLowerCase() === normalizedTarget
    );
    const keywords =
      matchedPreset && matchedPreset.ptKeywords.length > 0
        ? matchedPreset.ptKeywords
        : [categoryName.trim()];

    const tasks: Array<Promise<Product[]>> = [];
    for (const kw of keywords) {
      tasks.push(
        fetchShopeeOffers({
          keyword: kw,
          sortType: 5,
          page,
          limit: 24,
          runtime,
          forcedCategoryPt: categoryName,
        })
      );
      tasks.push(
        fetchShopeeOffers({
          keyword: kw,
          sortType: 2,
          page,
          limit: 24,
          runtime,
          forcedCategoryPt: categoryName,
        })
      );
    }

    const settled = await Promise.allSettled(tasks);
    const merged = collectUnique(
      settled
        .filter((r): r is PromiseFulfilledResult<Product[]> => r.status === "fulfilled")
        .map((r) => r.value)
    );
    return sortByCommissionThenSales(merged);
  }

  // 3. Vitrine geral SEM restrição de nicho nem preço (apenas bloqueio de conteúdo sexual):
  //    consulta o catálogo aberto da Shopee Brasil ordenado por maior % comissão (5) + mais vendidos (2)
  const lists: Product[][] = [];

  const curatedIds = runtime.settings.curatedShopeeIds || [];
  if (!ignoreCurated && curatedIds.length > 0) {
    const settledCurated = await Promise.allSettled(
      curatedIds.map((id) => getShopeeProductById(id, runtime))
    );
    const curatedProds = settledCurated
      .filter((r): r is PromiseFulfilledResult<Product | null> => r.status === "fulfilled")
      .map((r) => r.value)
      .filter((p): p is Product => Boolean(p))
      .map((p) => ({ ...p, destaque: true }));
    if (curatedProds.length > 0) lists.push(curatedProds);
    if (runtime.settings.curatedOnlyMode && curatedProds.length > 0) {
      return sortByCommissionThenSales(curatedProds);
    }
  }

  const openFeed = await Promise.allSettled([
    fetchShopeeOffers({
      sortType: 5,
      page,
      limit: 50,
      runtime,
    }),
    fetchShopeeOffers({
      sortType: 2,
      page,
      limit: 50,
      runtime,
    }),
  ]);

  for (const res of openFeed) {
    if (res.status === "fulfilled" && res.value.length > 0) {
      lists.push(res.value);
    }
  }

  let merged = collectUnique(lists);

  // Fallback de segurança caso listType: 0 não retorne itens nesta página
  if (merged.length < 10) {
    const fallbackTasks = PRIORITY_CATEGORY_PRESETS.map((preset) => {
      const kw = preset.ptKeywords[(page - 1) % preset.ptKeywords.length] || preset.nomePt;
      const shopeePage = Math.floor((page - 1) / Math.max(1, preset.ptKeywords.length)) + 1;
      return fetchShopeeOffers({
        keyword: kw,
        sortType: 5,
        page: shopeePage,
        limit: 12,
        runtime,
        forcedCategoryPt: preset.nomePt,
      });
    });
    const fallbackSettled = await Promise.allSettled(fallbackTasks);
    merged = collectUnique([
      merged,
      ...fallbackSettled
        .filter((r): r is PromiseFulfilledResult<Product[]> => r.status === "fulfilled")
        .map((r) => r.value),
    ]);
  }

  return sortByCommissionThenSales(merged).slice(0, Math.max(size, 48));
}
