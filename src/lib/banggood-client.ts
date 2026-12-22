import { getPresetById, isBlockedProductContent } from "./content-filter";
import { calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { CheckoutCustomer, Product, ProductVariant } from "./types";
import { apenasDigitos } from "./validators";

interface BanggoodTokenCache {
  token: string;
  expiresAt: number;
}

interface BanggoodCategory {
  cat_id: string;
  cat_name: string;
  parent_id?: string;
}

interface BanggoodCategoryCache {
  categories: BanggoodCategory[];
  fetchedAt: number;
}

const globalBg = globalThis as unknown as {
  __lnstoreBgToken?: BanggoodTokenCache;
  __lnstoreBgCats?: BanggoodCategoryCache;
};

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

  const cached = globalBg.__lnstoreBgToken;
  if (cached && Date.now() < cached.expiresAt - 60_000) {
    return cached.token;
  }

  const url = `https://api.banggood.com/getAccessToken?app_id=${encodeURIComponent(appId)}&app_secret=${encodeURIComponent(appSecret)}`;
  const resp = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(7000) });
  if (!resp.ok) {
    throw new Error(`Banggood getAccessToken retornou HTTP ${resp.status}.`);
  }

  const json = (await resp.json()) as {
    code?: number;
    access_token?: string;
    expires_in?: number;
    msg?: string;
    message?: string;
    data?: { access_token?: string; expires_in?: number };
  };

  const token = json.access_token || json.data?.access_token;
  if (!token) {
    throw new Error(
      json.msg ||
        json.message ||
        `Banggood não retornou access_token (code: ${json.code ?? "desconhecido"}).`
    );
  }

  const expiresInSec = Number(json.expires_in || json.data?.expires_in || 7000);
  globalBg.__lnstoreBgToken = {
    token,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
  return token;
}

/**
 * Busca a árvore de categorias reais da Banggood (/category/getCategoryList)
 * com cache em memória de 1 hora, filtrando conteúdo adulto.
 */
async function getBanggoodCategories(
  token: string,
  extraBlocked: string[]
): Promise<BanggoodCategory[]> {
  const cached = globalBg.__lnstoreBgCats;
  if (cached && Date.now() - cached.fetchedAt < 60 * 60 * 1000) {
    return cached.categories;
  }

  try {
    const resp = await fetch(
      `https://api.banggood.com/category/getCategoryList?access_token=${encodeURIComponent(token)}&page=1&lang=en`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!resp.ok) return [];
    const json = (await resp.json()) as {
      cat_list?: Array<Record<string, unknown>>;
      data?: { cat_list?: Array<Record<string, unknown>> };
    };
    const raw = json.cat_list || json.data?.cat_list || [];
    const parsed: BanggoodCategory[] = raw
      .map((c) => ({
        cat_id: String(c.cat_id || c.id || ""),
        cat_name: String(c.cat_name || c.name || ""),
        parent_id: c.parent_id ? String(c.parent_id) : undefined,
      }))
      .filter(
        (c) =>
          Boolean(c.cat_id) &&
          Boolean(c.cat_name) &&
          !isBlockedProductContent([c.cat_name], extraBlocked)
      );

    if (parsed.length > 0) {
      globalBg.__lnstoreBgCats = {
        categories: parsed,
        fetchedAt: Date.now(),
      };
    }
    return parsed;
  } catch {
    return [];
  }
}

const PRESET_TO_BG_CATEGORY_HINTS: Record<string, RegExp> = {
  automotivo: /(auto|car|motor|vehicle)/i,
  "casa-organizacao": /(home|garden|storage|kitchen|house)/i,
  "ferramentas-garagem": /(tool|industrial|hardware|drill|measure)/i,
  "iluminacao-smart": /(light|led|lamp|smart home)/i,
  "tech-escritorio": /(computer|office|electronic|phone|accessor)/i,
  "cozinha-pratica": /(kitchen|dining|appliance|home)/i,
  "pet-shop": /(pet|dog|cat)/i,
  "esporte-bem-estar": /(sport|outdoor|fitness|health)/i,
};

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

  const sku = String(item.sku || item.product_sku || pid);
  const titulo =
    override?.tituloPt ||
    String(item.product_title || item.product_name || item.title || "Produto Banggood");
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(item.cat_name || item.category_name || "Banggood");

  const precoUsd = parseCJPriceUsd(
    item.shop_price ?? item.product_price ?? item.price ?? item.market_price ?? 10
  );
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
  const mainImg = String(
    item.main_image || item.img || item.image || item.product_img || ""
  );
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
      "Importado via Banggood (Armazém China) com envio rastreado e impostos inclusos.",
    descricaoCompleta:
      override?.descricaoPt ||
      String(item.description || "") ||
      "Produto selecionado diretamente da Banggood com acompanhamento pelo WhatsApp e rastreamento completo.",
    especificacoes: [
      `Fornecedor: Banggood (${pid})`,
      `SKU: ${sku}`,
      "Armazém China (CN) • Envio rastreado para o Brasil",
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

async function fetchBanggoodList(params: {
  token: string;
  catId?: string;
  keyword?: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const { prioritizeChinaLowCost, maxSourceCostUsd, blockedKeywords } =
    params.runtime.settings;

  const search = new URLSearchParams({
    access_token: params.token,
    page: String(Math.max(1, params.page)),
    page_size: String(Math.min(params.size, 30)),
    lang: "en",
    currency: "USD",
  });
  if (params.catId) {
    search.set("cat_id", params.catId);
  }
  if (params.keyword?.trim()) {
    search.set("keyword", params.keyword.trim());
  }
  if (prioritizeChinaLowCost) {
    search.set("warehouse", "CN");
  }

  const resp = await fetch(
    `https://api.banggood.com/product/getProductList?${search.toString()}`,
    {
      headers: { Authorization: `Bearer ${params.token}` },
      next: { revalidate: 180 },
      signal: AbortSignal.timeout(8000),
    }
  );

  if (!resp.ok) {
    throw new Error(`Banggood getProductList retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    code?: number;
    msg?: string;
    message?: string;
    product_list?: Array<Record<string, unknown>>;
    data?: {
      product_list?: Array<Record<string, unknown>>;
      list?: Array<Record<string, unknown>>;
    };
  };

  if (
    typeof json.code === "number" &&
    json.code !== 0 &&
    json.code !== 200 &&
    !json.product_list &&
    !json.data?.product_list
  ) {
    throw new Error(
      json.msg || json.message || `Banggood retornou erro código ${json.code}`
    );
  }

  const rawItems =
    json.product_list || json.data?.product_list || json.data?.list || [];

  const filtered = rawItems
    .filter((item) => {
      const id = String(item.product_id || item.id || "");
      if (!id) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.product_title || ""),
          String(item.product_name || ""),
          String(item.title || ""),
          String(item.cat_name || ""),
          String(item.category_name || ""),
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
  if (!item || (!item.product_id && !item.product_name && !item.product_title)) {
    return null;
  }

  if (
    isBlockedProductContent(
      [
        String(item.product_title || ""),
        String(item.product_name || ""),
        String(item.cat_name || ""),
        String(item.description || ""),
      ],
      runtime.settings.blockedKeywords || []
    )
  ) {
    return null;
  }

  return mapBanggoodItemToProduct(
    { ...item, product_id: item.product_id || cleanId },
    runtime
  );
}

/**
 * Busca produtos na Banggood Dropshipping API:
 * - Busca livre: tenta por keyword e, se vazio, filtra sobre categorias oficiais.
 * - Vitrine automática: consulta /category/getCategoryList para pegar cat_id reais das
 *   Categorias Prioritárias do gestor e puxa os produtos com /product/getProductList.
 */
export async function searchBanggoodProducts(params: {
  keyword?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isBanggoodConfigured()) return [];

  const { runtime, keyword, page = 1, size = 24, ignoreCurated = false } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];
  const token = await getBanggoodAccessToken();
  if (!token) return [];

  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    const byKeyword = await fetchBanggoodList({
      token,
      keyword: keyword.trim(),
      page,
      size,
      runtime,
    });
    if (byKeyword.length > 0) return byKeyword;

    // Fallback: se a conta Banggood exigir cat_id, busca nas categorias correspondentes e filtra pelo termo
    const cats = await getBanggoodCategories(token, extraBlocked);
    const qLower = keyword.toLowerCase();
    const matchedCat =
      cats.find((c) => c.cat_name.toLowerCase().includes(qLower)) || cats[0];
    if (matchedCat) {
      const catItems = await fetchBanggoodList({
        token,
        catId: matchedCat.cat_id,
        page,
        size: 30,
        runtime,
      });
      const narrowed = catItems.filter((p) =>
        p.titulo.toLowerCase().includes(qLower)
      );
      return narrowed.length > 0 ? narrowed : catItems.slice(0, size);
    }
    return [];
  }

  const combined: Product[] = [];
  const seen = new Set<string>();

  // 1. IDs curados da Banggood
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

  // 2. Mapeia as Categorias Prioritárias do gestor para cat_id reais da Banggood
  const bgCategories = await getBanggoodCategories(token, extraBlocked);
  const priorityIds = runtime.settings.priorityCategories;
  const selectedTargets: Array<{ catId?: string; keyword?: string; nomePt: string }> = [];

  if (bgCategories.length > 0 && priorityIds.length > 0) {
    for (const presetId of priorityIds) {
      const preset = getPresetById(presetId);
      if (!preset) continue;
      const hintRx = PRESET_TO_BG_CATEGORY_HINTS[presetId];
      const match = hintRx
        ? bgCategories.find((c) => hintRx.test(c.cat_name))
        : undefined;
      if (match) {
        selectedTargets.push({ catId: match.cat_id, nomePt: preset.nomePt });
      }
    }
    // Se nenhum preset casou pelo nome, pega as 3 primeiras categorias seguras da Banggood
    if (selectedTargets.length === 0) {
      for (const c of bgCategories.slice(0, 3)) {
        selectedTargets.push({ catId: c.cat_id, nomePt: c.cat_name });
      }
    }
  } else if (priorityIds.length > 0) {
    for (const presetId of priorityIds) {
      const preset = getPresetById(presetId);
      if (!preset) continue;
      selectedTargets.push({
        keyword: preset.cjKeywords[0] || "car organizer",
        nomePt: preset.nomePt,
      });
    }
  }

  if (selectedTargets.length === 0) {
    const direct = await fetchBanggoodList({
      token,
      page,
      size,
      runtime,
    });
    return direct;
  }

  const perTarget = Math.max(6, Math.ceil(size / selectedTargets.length));
  let firstError: Error | null = null;

  const settled = await Promise.allSettled(
    selectedTargets.map(async (target) => {
      const items = await fetchBanggoodList({
        token,
        catId: target.catId,
        keyword: target.keyword,
        page,
        size: perTarget + 4,
        runtime,
        forcedCategoryPt: target.nomePt,
      });
      return items.slice(0, perTarget);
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
    } else if (!firstError && res.reason instanceof Error) {
      firstError = res.reason;
    }
  }

  if (combined.length === 0 && firstError) {
    throw firstError;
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
    message?: string;
  };
  if (!resp.ok || (!json.order_id && !json.data?.order_id)) {
    throw new Error(
      json.msg || json.message || `Banggood importOrder retornou HTTP ${resp.status}`
    );
  }
  return { banggoodOrderId: String(json.order_id || json.data?.order_id) };
}
