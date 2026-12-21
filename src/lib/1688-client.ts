import { getPresetById, isBlockedProductContent } from "./content-filter";
import { calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { Product, ProductVariant } from "./types";

function get1688ApiToken(): string {
  return process.env.API_1688_TOKEN?.trim() || process.env.TMAPI_TOKEN?.trim() || "";
}

function get1688BaseUrl(): string {
  return (process.env.API_1688_BASE_URL?.trim() || "https://api.tmapi.top").replace(
    /\/$/,
    ""
  );
}

export function is1688Configured(): boolean {
  return Boolean(get1688ApiToken());
}

function cnyToUsd(cny: number, runtime: EffectiveStoreRuntime): number {
  const usdRate = Math.max(1, runtime.exchangeRate.cotacaoEfetiva);
  const cnyRate = Math.max(0.1, runtime.exchangeRate.cotacaoCnyEfetiva);
  return Math.round(((cny * cnyRate) / usdRate) * 100) / 100;
}

function extractCnyPrice(raw: Record<string, unknown>): number {
  const direct = parseCJPriceUsd(
    raw.price ?? raw.price_min ?? raw.sale_price ?? raw.promotion_price
  );
  if (direct > 0) return direct;

  const priceInfo = raw.price_info;
  if (Array.isArray(priceInfo) && priceInfo.length > 0) {
    const first = priceInfo[0] as Record<string, unknown>;
    const tierPrice = parseCJPriceUsd(first.price);
    if (tierPrice > 0) return tierPrice;
  } else if (priceInfo && typeof priceInfo === "object") {
    const obj = priceInfo as Record<string, unknown>;
    const p = parseCJPriceUsd(obj.price ?? obj.price_min ?? obj.origin_price);
    if (p > 0) return p;
  }

  return 25; // fallback razoável em CNY
}

function map1688ItemToProduct(
  raw: Record<string, unknown>,
  runtime: EffectiveStoreRuntime,
  forcedCategoryPt?: string
): Product {
  const rawId = String(raw.item_id || raw.offer_id || raw.id || "");
  const pid = rawId.startsWith("1688-") ? rawId : `1688-${rawId}`;
  const override =
    runtime.settings.cjCuratedOverrides[pid] ||
    runtime.settings.cjCuratedOverrides[rawId];

  const titulo =
    override?.tituloPt ||
    String(raw.title_en || raw.title || raw.subject || "Produto Importado 1688.com");
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(raw.category_name || "1688.com China");

  const custoCny = extractCnyPrice(raw);
  const precoUsd = Math.max(0.5, cnyToUsd(custoCny, runtime));
  const pricing = calcularPrecoBrasil(precoUsd, {
    cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
    freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
    margemLucro: runtime.settings.profitMarginPercent / 100,
    icmsRate: runtime.settings.icmsRatePercent / 100,
  });

  const imgList: string[] = [];
  if (Array.isArray(raw.img_urls)) {
    for (const u of raw.img_urls) {
      if (typeof u === "string" && u.startsWith("http")) imgList.push(u);
    }
  }
  const singleImg = String(raw.img || raw.pic_url || raw.main_img || raw.image || "");
  if (singleImg.startsWith("http") && !imgList.includes(singleImg)) {
    imgList.unshift(singleImg);
  }
  const imagemPrincipal = imgList[0] || "/images/products/suporte-magnetico.jpg";
  const galeria = imgList.length > 0 ? imgList.slice(0, 6) : [imagemPrincipal];

  const rawSkus = Array.isArray(raw.skus)
    ? (raw.skus as Array<Record<string, unknown>>)
    : [];

  const variantes: ProductVariant[] =
    rawSkus.length > 0
      ? rawSkus.slice(0, 12).map((skuItem, idx) => {
          const skuId = String(skuItem.sku_id || skuItem.spec_id || `${rawId}-${idx}`);
          const skuCny = parseCJPriceUsd(skuItem.price ?? custoCny) || custoCny;
          const skuUsd = Math.max(0.5, cnyToUsd(skuCny, runtime));
          const skuPricing = calcularPrecoBrasil(skuUsd, {
            cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
            freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
            margemLucro: runtime.settings.profitMarginPercent / 100,
            icmsRate: runtime.settings.icmsRatePercent / 100,
          });
          return {
            id: `1688-v-${skuId}`,
            vid: `1688-${skuId}`,
            sku: `1688-${skuId}`.slice(0, 32),
            nome: String(skuItem.properties || skuItem.name || `Opção ${idx + 1}`),
            imagem: String(skuItem.img || skuItem.pic_url || imagemPrincipal),
            precoUsd: skuUsd,
            precoBrl: skuPricing.precoSugeridoBrl,
            estoque: Number(skuItem.stock ?? skuItem.quantity ?? 50) || 50,
            pricing: skuPricing,
          };
        })
      : [
          {
            id: `${pid}-default`,
            vid: pid,
            sku: pid,
            nome: "Padrão",
            imagem: imagemPrincipal,
            precoUsd,
            precoBrl: pricing.precoSugeridoBrl,
            estoque: Number(raw.stock ?? 60) || 60,
            pricing,
          },
        ];

  const mainVariant = variantes[0];
  const fornecedorUrl =
    String(raw.detail_url || raw.product_url || "") ||
    (rawId ? `https://detail.1688.com/offer/${rawId.replace(/^1688-/, "")}.html` : undefined);

  return {
    id: pid,
    pid,
    sku: pid,
    titulo,
    categoria,
    descricaoCurta:
      override?.descricaoPt ||
      "Direto de fábrica chinesa na 1688.com com conversão automática em Yuan, impostos inclusos e rastreio completo.",
    descricaoCompleta:
      override?.descricaoPt ||
      "Produto selecionado diretamente de fábrica na 1688.com (China) com preço competitivo de atacado, impostos reservados e envio rastreado para todo o Brasil.",
    especificacoes: [
      `Origem: Fábrica China • 1688.com (ID ${rawId.replace(/^1688-/, "")})`,
      `Custo referência fábrica: ¥ ${custoCny.toFixed(2)} CNY`,
      "Câmbio Yuan (CNY) atualizado automaticamente",
      "Impostos de importação inclusos • Rastreio completo",
    ],
    imagemPrincipal,
    galeria,
    precoUsd: mainVariant.precoUsd,
    precoBrl: mainVariant.precoBrl,
    precoOriginalBrl: mainVariant.pricing.precoOriginalBrl,
    estoqueTotal: variantes.reduce((acc, v) => acc + v.estoque, 0),
    prazoEntrega: "15 a 28 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: Number(raw.sale_count ?? 38) > 0 ? Math.min(250, Number(raw.sale_count ?? 38)) : 38,
    badge: "1688 China",
    fonte: "1688",
    fornecedorNome: "1688.com",
    fornecedorUrl,
    custoMoeda: "CNY",
    custoOriginal: custoCny,
    pricing: mainVariant.pricing,
    variantes,
  };
}

async function fetch1688ByKeyword(params: {
  keyword: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const token = get1688ApiToken();
  if (!token) return [];

  const { prioritizeChinaLowCost, maxSourceCostUsd, blockedKeywords } =
    params.runtime.settings;

  const search = new URLSearchParams({
    keyword: params.keyword.trim(),
    page: String(params.page),
    page_size: String(Math.min(params.size, 24)),
    language: "en",
    sort: prioritizeChinaLowCost ? "price_up" : "sales",
  });

  const resp = await fetch(
    `${get1688BaseUrl()}/1688/global/search/items?${search.toString()}`,
    {
      headers: {
        apikey: token,
        apiToken: token,
      },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!resp.ok) {
    throw new Error(`API 1688 retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    code?: number;
    msg?: string;
    data?: { items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
    items?: Array<Record<string, unknown>>;
  };

  const items = Array.isArray(json.data)
    ? json.data
    : json.data?.items || json.items || [];

  const filtered = items
    .filter((item) => {
      if (!item.item_id && !item.offer_id && !item.id) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.title_en || ""),
          String(item.title || ""),
          String(item.subject || ""),
          String(item.category_name || ""),
        ],
        blockedKeywords || []
      );
      return !blocked;
    })
    .map((item) => map1688ItemToProduct(item, params.runtime, params.forcedCategoryPt))
    .filter((prod) => (maxSourceCostUsd > 0 ? prod.precoUsd <= maxSourceCostUsd : true));

  if (prioritizeChinaLowCost) {
    filtered.sort((a, b) => a.precoUsd - b.precoUsd);
  }

  return filtered;
}

export async function get1688ProductById(
  idRaw: string,
  runtime: EffectiveStoreRuntime
): Promise<Product | null> {
  const token = get1688ApiToken();
  if (!token) return null;

  const cleanId = idRaw.replace(/^1688-/i, "").trim();
  if (!cleanId) return null;

  const resp = await fetch(
    `${get1688BaseUrl()}/1688/item_detail?item_id=${encodeURIComponent(cleanId)}&language=en`,
    {
      headers: {
        apikey: token,
        apiToken: token,
      },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!resp.ok) return null;
  const json = (await resp.json()) as { data?: Record<string, unknown> };
  const raw = json.data;
  if (!raw) return null;

  if (
    isBlockedProductContent(
      [
        String(raw.title_en || ""),
        String(raw.title || ""),
        String(raw.category_name || ""),
      ],
      runtime.settings.blockedKeywords || []
    )
  ) {
    return null;
  }

  return map1688ItemToProduct({ ...raw, item_id: raw.item_id || cleanId }, runtime);
}

export async function search1688Products(params: {
  keyword?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!is1688Configured()) return [];

  const { runtime, keyword, page = 1, size = 10, ignoreCurated = false } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];

  // 1. Busca livre (gestor ou busca na loja)
  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    return fetch1688ByKeyword({
      keyword: keyword.trim(),
      page,
      size,
      runtime,
    });
  }

  const combined: Product[] = [];
  const seen = new Set<string>();

  // 2. IDs curados da 1688.com
  const curatedIds = runtime.settings.curated1688Ids || [];
  if (!ignoreCurated && curatedIds.length > 0) {
    const settled = await Promise.allSettled(
      curatedIds.map((id) => get1688ProductById(id, runtime))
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

  // 3. Busca automática seguindo as Categorias Prioritárias do Gestor
  const priorityIds = runtime.settings.priorityCategories;
  if (priorityIds.length > 0) {
    const perCat = Math.max(2, Math.ceil(size / priorityIds.length));
    const settled = await Promise.allSettled(
      priorityIds.map(async (catId) => {
        const preset = getPresetById(catId);
        if (!preset) return [];
        const items = await fetch1688ByKeyword({
          keyword: preset.cjKeywords[0] || "home organizer",
          page,
          size: perCat + 3,
          runtime,
          forcedCategoryPt: preset.nomePt,
        });
        return items.slice(0, perCat);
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
