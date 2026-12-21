import crypto from "crypto";
import { getPresetById, isBlockedProductContent } from "./content-filter";
import { arredondarPsicologico } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { PricingBreakdown, Product, ProductVariant } from "./types";

const SHOPEE_GRAPHQL_URL = "https://open-api.affiliate.shopee.com.br/graphql";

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

  const precoOriginalBrl = arredondarPsicologico(precoFinalBrl * 1.22);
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
  const titulo = override?.tituloPt || String(node.productName || "Oferta Shopee Brasil");
  const categoria = override?.categoriaPt || forcedCategoryPt || "Achados Shopee";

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
    descricaoCurta:
      override?.descricaoPt ||
      `Oferta selecionada na Shopee Brasil${node.shopName ? ` (${node.shopName})` : ""} com envio rápido e garantia Shopee.`,
    descricaoCompleta:
      override?.descricaoPt ||
      `Produto selecionado diretamente na Shopee Brasil${node.shopName ? ` pela loja ${node.shopName}` : ""}. Preço competitivo em Reais sem surpresas.`,
    especificacoes: [
      `Fornecedor: Shopee Brasil (ID ${rawId})`,
      node.shopName ? `Loja parceira: ${node.shopName}` : "Compra protegida Shopee",
      modoAfiliado
        ? "Oferta direta com preço original Shopee"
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
    badge: "Shopee BR",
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

async function fetchShopeeByKeyword(params: {
  keyword: string;
  page: number;
  limit: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const query = `
    query ProductOfferV2($keyword: String, $page: Int, $limit: Int) {
      productOfferV2(keyword: $keyword, sortType: 2, page: $page, limit: $limit) {
        nodes {
          itemId
          productName
          imageUrl
          priceMin
          priceMax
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
  }>(query, {
    keyword: params.keyword.trim(),
    page: Math.max(1, params.page),
    limit: Math.min(params.limit, 24),
  });

  const nodes = data?.productOfferV2?.nodes || [];
  const extraBlocked = params.runtime.settings.blockedKeywords || [];
  const maxCostBrl =
    params.runtime.settings.maxSourceCostUsd > 0
      ? params.runtime.settings.maxSourceCostUsd * params.runtime.exchangeRate.cotacaoEfetiva
      : 0;

  const mapped = nodes
    .filter((n) => {
      if (!n.itemId || !n.productName) return false;
      return !isBlockedProductContent([n.productName, n.shopName], extraBlocked);
    })
    .map((n) => mapShopeeNodeToProduct(n, params.runtime, params.forcedCategoryPt))
    .filter((p) => (maxCostBrl > 0 ? (p.custoOriginal || p.precoBrl) <= maxCostBrl : true));

  if (params.runtime.settings.prioritizeChinaLowCost) {
    mapped.sort((a, b) => a.precoBrl - b.precoBrl);
  }

  return mapped;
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
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isShopeeConfigured()) return [];

  const { runtime, keyword, page = 1, size = 12, ignoreCurated = false } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];

  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    return fetchShopeeByKeyword({
      keyword: keyword.trim(),
      page,
      limit: size,
      runtime,
    });
  }

  const combined: Product[] = [];
  const seen = new Set<string>();

  const curatedIds = runtime.settings.curatedShopeeIds || [];
  if (!ignoreCurated && curatedIds.length > 0) {
    const settled = await Promise.allSettled(
      curatedIds.map((id) => getShopeeProductById(id, runtime))
    );
    for (const res of settled) {
      if (res.status === "fulfilled" && res.value && !seen.has(res.value.id)) {
        seen.add(res.value.id);
        combined.push({ ...res.value, destaque: true });
      }
    }
    if (runtime.settings.curatedOnlyMode && combined.length > 0) {
      return combined;
    }
  }

  const priorityIds = runtime.settings.priorityCategories;
  if (priorityIds.length > 0) {
    const perCat = Math.max(3, Math.ceil(size / priorityIds.length));
    const settled = await Promise.allSettled(
      priorityIds.map(async (catId) => {
        const preset = getPresetById(catId);
        if (!preset) return [];
        const kw = preset.ptKeywords[0] || preset.nomePt;
        const found = await fetchShopeeByKeyword({
          keyword: kw,
          page,
          limit: perCat + 3,
          runtime,
          forcedCategoryPt: preset.nomePt,
        });
        return found.slice(0, perCat);
      })
    );

    for (const res of settled) {
      if (res.status === "fulfilled") {
        for (const prod of res.value) {
          if (!seen.has(prod.id)) {
            seen.add(prod.id);
            combined.push(prod);
          }
        }
      }
    }
  }

  return combined.slice(0, Math.max(size, curatedIds.length));
}
