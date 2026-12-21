import { getPresetById, isBlockedProductContent } from "./content-filter";
import { calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { CheckoutCustomer, Product, ProductVariant } from "./types";
import { apenasDigitos } from "./validators";

interface BanggoodTokenCache {
  token: string;
  expiresAt: number;
}

let bgTokenCache: BanggoodTokenCache | null = null;

export function isBanggoodConfigured(): boolean {
  return Boolean(
    process.env.BANGGOOD_API_KEY?.trim() ||
      (process.env.BANGGOOD_APP_ID?.trim() && process.env.BANGGOOD_APP_SECRET?.trim())
  );
}

async function getBanggoodAccessToken(): Promise<string | null> {
  const directKey = process.env.BANGGOOD_API_KEY?.trim();
  if (directKey) return directKey;

  const appId = process.env.BANGGOOD_APP_ID?.trim();
  const appSecret = process.env.BANGGOOD_APP_SECRET?.trim();
  if (!appId || !appSecret) return null;

  if (bgTokenCache && Date.now() < bgTokenCache.expiresAt - 60_000) {
    return bgTokenCache.token;
  }

  const url = `https://api.banggood.com/getAccessToken?app_id=${encodeURIComponent(appId)}&app_secret=${encodeURIComponent(appSecret)}`;
  const resp = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!resp.ok) {
    throw new Error(`Banggood API retornou HTTP ${resp.status} ao obter token.`);
  }

  const json = (await resp.json()) as {
    code?: number;
    access_token?: string;
    expires_in?: number;
    msg?: string;
  };

  if (!json.access_token) {
    throw new Error(json.msg || "Banggood não retornou access_token válido.");
  }

  bgTokenCache = {
    token: json.access_token,
    expiresAt: Date.now() + (Number(json.expires_in) || 7000) * 1000,
  };
  return bgTokenCache.token;
}

function mapBanggoodItemToProduct(
  item: Record<string, unknown>,
  runtime: EffectiveStoreRuntime,
  forcedCategoryPt?: string
): Product {
  const rawId = String(item.product_id || item.id || "");
  const pid = rawId.startsWith("BG-") ? rawId : `BG-${rawId}`;
  const override =
    runtime.settings.cjCuratedOverrides[pid] ||
    runtime.settings.cjCuratedOverrides[rawId];

  const sku = String(item.sku || pid);
  const titulo =
    override?.tituloPt ||
    String(item.product_name || item.title || "Produto Banggood");
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(item.cat_name || item.category_name || "Banggood");
  const precoUsd = parseCJPriceUsd(item.product_price ?? item.price ?? 10);
  const pricing = calcularPrecoBrasil(precoUsd, {
    cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
    freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
    margemLucro: runtime.settings.profitMarginPercent / 100,
    icmsRate: runtime.settings.icmsRatePercent / 100,
  });

  const imgList: string[] = [];
  if (Array.isArray(item.image_list)) {
    for (const img of item.image_list) {
      if (typeof img === "string" && img.startsWith("http")) imgList.push(img);
    }
  }
  const mainImg = String(item.img || item.image || item.product_img || "");
  if (mainImg.startsWith("http") && !imgList.includes(mainImg)) {
    imgList.unshift(mainImg);
  }
  const imagem = imgList[0] || "/images/products/suporte-magnetico.jpg";
  const galeria = imgList.length > 0 ? imgList.slice(0, 6) : [imagem];
  const fornecedorUrl = String(item.product_url || item.url || "");

  const rawPoa = Array.isArray(item.poa_list)
    ? (item.poa_list as Array<Record<string, unknown>>)
    : [];

  const variantes: ProductVariant[] =
    rawPoa.length > 0
      ? rawPoa.slice(0, 12).map((poa, idx) => {
          const poaId = String(poa.poa_id || `${rawId}-${idx}`);
          const poaUsd = parseCJPriceUsd(poa.poa_price ?? precoUsd) || precoUsd;
          const poaPricing = calcularPrecoBrasil(poaUsd, {
            cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
            freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
            margemLucro: runtime.settings.profitMarginPercent / 100,
            icmsRate: runtime.settings.icmsRatePercent / 100,
          });
          return {
            id: `bg-v-${poaId}`,
            vid: `BG-${rawId}-${poaId}`,
            sku: String(poa.poa_sku || sku),
            nome: String(poa.poa_name || `Opção ${idx + 1}`),
            imagem: String(poa.poa_img || imagem),
            precoUsd: poaUsd,
            precoBrl: poaPricing.precoSugeridoBrl,
            estoque: Number(poa.stock ?? 30) || 30,
            pricing: poaPricing,
          };
        })
      : [
          {
            id: `${pid}-default`,
            vid: pid,
            sku,
            nome: "Padrão",
            imagem,
            precoUsd,
            precoBrl: pricing.precoSugeridoBrl,
            estoque: Number(item.stock ?? 30) || 30,
            pricing,
          },
        ];

  const mainVar = variantes[0];

  return {
    id: pid,
    pid,
    sku,
    titulo,
    categoria,
    descricaoCurta:
      override?.descricaoPt ||
      "Importado via Banggood Dropshipping (Armazém China) com rastreio internacional e impostos inclusos.",
    descricaoCompleta:
      override?.descricaoPt ||
      String(item.description || "") ||
      "Produto selecionado diretamente da Banggood com acompanhamento pelo WhatsApp e rastreamento completo.",
    especificacoes: [
      `Fornecedor: Banggood (${pid})`,
      `SKU: ${sku}`,
      "Armazém China (CN) • Impostos de importação inclusos",
    ],
    imagemPrincipal: imagem,
    galeria,
    precoUsd: mainVar.precoUsd,
    precoBrl: mainVar.precoBrl,
    precoOriginalBrl: mainVar.pricing.precoOriginalBrl,
    estoqueTotal: variantes.reduce((acc, v) => acc + v.estoque, 0),
    prazoEntrega: "14 a 28 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 34,
    badge: "Banggood",
    fonte: "banggood",
    fornecedorNome: "Banggood",
    fornecedorUrl: fornecedorUrl || undefined,
    custoMoeda: "USD",
    custoOriginal: mainVar.precoUsd,
    pricing: mainVar.pricing,
    variantes,
  };
}

async function fetchBanggoodByKeyword(params: {
  keyword: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const token = await getBanggoodAccessToken();
  if (!token) return [];

  const { prioritizeChinaLowCost, maxSourceCostUsd, blockedKeywords } =
    params.runtime.settings;

  const search = new URLSearchParams({
    access_token: token,
    page: String(params.page),
    page_size: String(Math.min(params.size, 30)),
    lang: "en",
    currency: "USD",
  });
  if (params.keyword.trim()) {
    search.set("keyword", params.keyword.trim());
  }
  if (prioritizeChinaLowCost) {
    search.set("warehouse", "CN");
  }

  const resp = await fetch(
    `https://api.banggood.com/product/getProductList?${search.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(7000),
    }
  );

  if (!resp.ok) {
    throw new Error(`Banggood API retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    product_list?: Array<Record<string, unknown>>;
    data?: { product_list?: Array<Record<string, unknown>> };
  };

  const rawItems = json.product_list || json.data?.product_list || [];

  const filtered = rawItems
    .filter((item) => {
      const id = String(item.product_id || item.id || "");
      if (!id) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.product_name || item.title || ""),
          String(item.cat_name || item.category_name || ""),
          String(item.description || ""),
        ],
        blockedKeywords || []
      );
      return !blocked;
    })
    .map((item) => mapBanggoodItemToProduct(item, params.runtime, params.forcedCategoryPt))
    .filter((prod) => (maxSourceCostUsd > 0 ? prod.precoUsd <= maxSourceCostUsd : true));

  if (prioritizeChinaLowCost) {
    filtered.sort((a, b) => a.precoUsd - b.precoUsd);
  }

  return filtered;
}

export async function getBanggoodProductById(
  idRaw: string,
  runtime: EffectiveStoreRuntime
): Promise<Product | null> {
  if (!isBanggoodConfigured()) return null;
  const token = await getBanggoodAccessToken();
  if (!token) return null;

  const cleanId = idRaw.replace(/^BG-/i, "").trim();
  if (!cleanId) return null;

  const resp = await fetch(
    `https://api.banggood.com/product/getProductInfo?product_id=${encodeURIComponent(cleanId)}&access_token=${encodeURIComponent(token)}&lang=en&currency=USD`,
    {
      headers: { Authorization: `Bearer ${token}` },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(7000),
    }
  );
  if (!resp.ok) return null;

  const json = (await resp.json()) as Record<string, unknown>;
  const item = (json.data as Record<string, unknown> | undefined) || json;
  if (!item || (!item.product_id && !item.product_name)) return null;

  if (
    isBlockedProductContent(
      [
        String(item.product_name || ""),
        String(item.cat_name || ""),
        String(item.description || ""),
      ],
      runtime.settings.blockedKeywords || []
    )
  ) {
    return null;
  }

  return mapBanggoodItemToProduct({ ...item, product_id: item.product_id || cleanId }, runtime);
}

/**
 * Busca produtos na Banggood Dropshipping API seguindo a mesma lógica da CJ:
 * busca livre, IDs curados e Categorias Prioritárias com filtro anti-sexshop e armazém CN.
 */
export async function searchBanggoodProducts(params: {
  keyword?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isBanggoodConfigured()) return [];

  const { runtime, keyword, page = 1, size = 10, ignoreCurated = false } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];

  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    return fetchBanggoodByKeyword({
      keyword: keyword.trim(),
      page,
      size,
      runtime,
    });
  }

  const combined: Product[] = [];
  const seen = new Set<string>();

  const curatedIds = runtime.settings.curatedBanggoodIds || [];
  if (!ignoreCurated && curatedIds.length > 0) {
    const settled = await Promise.allSettled(
      curatedIds.map((id) => getBanggoodProductById(id, runtime))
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
    const perCat = Math.max(2, Math.ceil(size / priorityIds.length));
    const settled = await Promise.allSettled(
      priorityIds.map(async (catId) => {
        const preset = getPresetById(catId);
        if (!preset) return [];
        const items = await fetchBanggoodByKeyword({
          keyword: preset.cjKeywords[0] || "car organizer",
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

export async function createBanggoodOrder(params: {
  orderNumber: string;
  cliente: CheckoutCustomer;
  products: Array<{ productId: string; quantity: number }>;
}): Promise<{ banggoodOrderId: string }> {
  const token = await getBanggoodAccessToken();
  if (!token) throw new Error("Banggood API não configurada.");

  const resp = await fetch("https://api.banggood.com/order/importOrder", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      access_token: token,
      sale_record_id: params.orderNumber,
      delivery_name: params.cliente.nomeCompleto,
      delivery_country: "BR",
      delivery_state: params.cliente.estado,
      delivery_city: params.cliente.cidade,
      delivery_street_address: `${params.cliente.rua}, ${params.cliente.numero}`,
      delivery_street_address2: `${params.cliente.bairro} ${params.cliente.complemento || ""}`.trim(),
      delivery_postcode: apenasDigitos(params.cliente.cep),
      delivery_telephone: apenasDigitos(params.cliente.whatsapp),
      tax_number: apenasDigitos(params.cliente.cpf),
      product_list: params.products.map((p) => ({
        product_id: p.productId.replace(/^BG-/i, ""),
        quantity: p.quantity,
        warehouse: "CN",
      })),
    }),
    cache: "no-store",
  });

  const json = (await resp.json()) as {
    order_id?: string;
    data?: { order_id?: string };
    msg?: string;
  };
  if (!resp.ok || (!json.order_id && !json.data?.order_id)) {
    throw new Error(json.msg || `Banggood importOrder retornou HTTP ${resp.status}`);
  }
  return { banggoodOrderId: String(json.order_id || json.data?.order_id) };
}
