import crypto from "crypto";
import { getPresetById, isBlockedProductContent } from "./content-filter";
import { arredondarPsicologico, calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { CheckoutCustomer, PricingBreakdown, Product, ProductVariant } from "./types";
import { apenasDigitos } from "./validators";

type BanggoodApiMode = "affiliate" | "dropship";

interface BanggoodTokenCache {
  token: string;
  mode: BanggoodApiMode;
  expiresAt: number;
}

interface BanggoodCategory {
  cat_id: string;
  cat_name: string;
  parent_id?: string;
}

interface BanggoodCategoryCache {
  categories: BanggoodCategory[];
  mode: BanggoodApiMode;
  fetchedAt: number;
}

const globalBg = globalThis as unknown as {
  __lnstoreBgToken?: BanggoodTokenCache;
  __lnstoreBgCats?: BanggoodCategoryCache;
};

function getBanggoodKeySecret(): { apiKey: string; apiSecret: string } | null {
  const apiKey =
    process.env.BANGGOOD_APP_ID?.trim() || process.env.BANGGOOD_API_KEY?.trim() || "";
  const apiSecret = process.env.BANGGOOD_APP_SECRET?.trim() || "";
  if (apiKey && apiSecret) return { apiKey, apiSecret };
  return null;
}

export function isBanggoodConfigured(): boolean {
  return Boolean(
    getBanggoodKeySecret() || process.env.BANGGOOD_API_KEY?.trim()
  );
}

/**
 * Tenta autenticar na Banggood Affiliate Data API (https://affapi.banggood.com/getAccessToken)
 * usando assinatura MD5 oficial: md5("api_key=...&api_secret=...&noncestr=...&timestamp=...")
 */
async function tryAffiliateToken(
  apiKey: string,
  apiSecret: string
): Promise<{ token: string; expiresInSec: number } | { error: string }> {
  const noncestr = crypto.randomBytes(8).toString("hex");
  const timestamp = String(Math.floor(Date.now() / 1000));

  const signParams: Record<string, string> = {
    api_key: apiKey,
    api_secret: apiSecret,
    noncestr,
    timestamp,
  };
  const sortedKeys = Object.keys(signParams).sort();
  const baseStr = sortedKeys.map((k) => `${k}=${signParams[k]}`).join("&");
  const signature = crypto.createHash("md5").update(baseStr, "utf8").digest("hex");

  const url = `https://affapi.banggood.com/getAccessToken?api_key=${encodeURIComponent(apiKey)}&noncestr=${encodeURIComponent(noncestr)}&timestamp=${encodeURIComponent(timestamp)}&signature=${encodeURIComponent(signature)}`;

  try {
    const resp = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      code?: number;
      msg?: string;
      message?: string;
      access_token?: string;
      expires_in?: number;
      result?: { access_token?: string; expires_in?: number };
      data?: { access_token?: string; expires_in?: number };
    };

    const token =
      json.access_token || json.result?.access_token || json.data?.access_token;
    if (token) {
      return {
        token,
        expiresInSec: Number(
          json.expires_in || json.result?.expires_in || json.data?.expires_in || 7000
        ),
      };
    }

    return {
      error:
        json.msg ||
        json.message ||
        `affapi retornou HTTP ${resp.status} (code: ${json.code ?? "?"})`,
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "falha de conexão em affapi.banggood.com",
    };
  }
}

/**
 * Tenta autenticar na Banggood Dropshipping API (https://api.banggood.com/getAccessToken)
 */
async function tryDropshipToken(
  appId: string,
  appSecret: string
): Promise<{ token: string; expiresInSec: number } | { error: string }> {
  const url = `https://api.banggood.com/getAccessToken?app_id=${encodeURIComponent(appId)}&app_secret=${encodeURIComponent(appSecret)}`;
  try {
    const resp = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      code?: number;
      msg?: string;
      message?: string;
      access_token?: string;
      expires_in?: number;
      data?: { access_token?: string; expires_in?: number };
    };

    const token = json.access_token || json.data?.access_token;
    if (token) {
      return {
        token,
        expiresInSec: Number(json.expires_in || json.data?.expires_in || 7000),
      };
    }

    return {
      error:
        json.msg ||
        json.message ||
        `api retornou HTTP ${resp.status} (code: ${json.code ?? "?"})`,
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "falha de conexão em api.banggood.com",
    };
  }
}

async function getBanggoodSession(): Promise<{
  token: string;
  mode: BanggoodApiMode;
} | null> {
  const cached = globalBg.__lnstoreBgToken;
  if (cached && Date.now() < cached.expiresAt - 60_000) {
    return { token: cached.token, mode: cached.mode };
  }

  const pair = getBanggoodKeySecret();
  if (!pair) {
    const direct = process.env.BANGGOOD_API_KEY?.trim();
    if (direct) return { token: direct, mode: "affiliate" };
    return null;
  }

  // 1. Tenta Banggood Affiliate API (affapi.banggood.com) primeiro
  const affRes = await tryAffiliateToken(pair.apiKey, pair.apiSecret);
  if ("token" in affRes) {
    globalBg.__lnstoreBgToken = {
      token: affRes.token,
      mode: "affiliate",
      expiresAt: Date.now() + affRes.expiresInSec * 1000,
    };
    return { token: affRes.token, mode: "affiliate" };
  }

  // 2. Fallback para Banggood Dropshipping API (api.banggood.com)
  const dropRes = await tryDropshipToken(pair.apiKey, pair.apiSecret);
  if ("token" in dropRes) {
    globalBg.__lnstoreBgToken = {
      token: dropRes.token,
      mode: "dropship",
      expiresAt: Date.now() + dropRes.expiresInSec * 1000,
    };
    return { token: dropRes.token, mode: "dropship" };
  }

  throw new Error(
    `Affiliate (${affRes.error}) | Dropship (${dropRes.error})`
  );
}

async function getBanggoodCategories(
  session: { token: string; mode: BanggoodApiMode },
  extraBlocked: string[]
): Promise<BanggoodCategory[]> {
  const cached = globalBg.__lnstoreBgCats;
  if (
    cached &&
    cached.mode === session.mode &&
    Date.now() - cached.fetchedAt < 60 * 60 * 1000
  ) {
    return cached.categories;
  }

  try {
    const urls =
      session.mode === "affiliate"
        ? [
            "https://affapi.banggood.com/product/category?lang=en-GB",
            "https://affapi.banggood.com/category/list?lang=en-GB",
          ]
        : [
            `https://api.banggood.com/category/getCategoryList?access_token=${encodeURIComponent(session.token)}&page=1&lang=en`,
          ];

    for (const url of urls) {
      const resp = await fetch(url, {
        headers:
          session.mode === "affiliate"
            ? { "access-token": session.token }
            : { Authorization: `Bearer ${session.token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(6500),
      });
      if (!resp.ok) continue;

      const json = (await resp.json().catch(() => ({}))) as {
        cat_list?: Array<Record<string, unknown>>;
        category_list?: Array<Record<string, unknown>>;
        result?: {
          cat_list?: Array<Record<string, unknown>>;
          category_list?: Array<Record<string, unknown>>;
          list?: Array<Record<string, unknown>>;
        } | Array<Record<string, unknown>>;
        data?: {
          cat_list?: Array<Record<string, unknown>>;
          list?: Array<Record<string, unknown>>;
        } | Array<Record<string, unknown>>;
      };

      const raw =
        json.cat_list ||
        json.category_list ||
        (Array.isArray(json.result)
          ? json.result
          : json.result?.cat_list || json.result?.category_list || json.result?.list) ||
        (Array.isArray(json.data)
          ? json.data
          : json.data?.cat_list || json.data?.list) ||
        [];

      const parsed: BanggoodCategory[] = raw
        .map((c) => ({
          cat_id: String(c.cat_id || c.category_id || c.id || ""),
          cat_name: String(c.cat_name || c.category_name || c.name || ""),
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
          mode: session.mode,
          fetchedAt: Date.now(),
        };
        return parsed;
      }
    }
    return [];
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
  mode: BanggoodApiMode,
  forcedCategoryPt?: string
): Product {
  const rawId = String(item.product_id || item.products_id || item.id || "");
  const pid = rawId.startsWith("BG-") ? rawId : `BG-${rawId}`;
  const override =
    runtime.settings.cjCuratedOverrides[pid] ||
    runtime.settings.cjCuratedOverrides[rawId];

  const sku = String(item.sku || item.product_sku || pid);
  const titulo =
    override?.tituloPt ||
    String(
      item.product_title ||
        item.product_name ||
        item.products_name ||
        item.title ||
        "Produto Banggood"
    );
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(item.cat_name || item.category_name || "Banggood");

  const precoUsd = parseCJPriceUsd(
    item.product_price ??
      item.shop_price ??
      item.sale_price ??
      item.price ??
      item.market_price ??
      10
  );
  const usdRate = Math.max(1, runtime.exchangeRate.cotacaoEfetiva);

  const imgCandidates = [
    item.view_image,
    item.list_grid_image,
    item.main_image,
    item.small_image,
    item.img,
    item.image,
    item.product_img,
  ];
  const imgList: string[] = [];
  if (Array.isArray(item.image_list)) {
    for (const img of item.image_list) {
      if (typeof img === "string" && img.startsWith("http")) imgList.push(img);
    }
  }
  for (const cand of imgCandidates) {
    if (typeof cand === "string" && cand.startsWith("http") && !imgList.includes(cand)) {
      imgList.push(cand);
    }
  }
  const imagem = imgList[0] || "/images/products/suporte-magnetico.jpg";
  const galeria = imgList.length > 0 ? imgList.slice(0, 6) : [imagem];

  const fornecedorUrl = String(
    item.aff_url ||
      item.affiliate_url ||
      item.promotion_url ||
      item.product_url ||
      item.url ||
      ""
  );
  const isAffiliateMode = mode === "affiliate" && Boolean(fornecedorUrl);

  let pricing: PricingBreakdown;
  if (isAffiliateMode) {
    const precoBrlDireto = Math.round(precoUsd * usdRate * 100) / 100;
    pricing = {
      custoProdutoUsd: precoUsd,
      freteEstimadoUsd: 0,
      cotacaoUsdBrl: usdRate,
      baseAduaneiraBrl: precoBrlDireto,
      impostoImportacaoBrl: 0,
      icmsBrl: 0,
      impostosTotaisBrl: 0,
      custoTotalComImpostosBrl: precoBrlDireto,
      margemLucroPercent: 0,
      precoSugeridoBrl: precoBrlDireto,
      precoOriginalBrl: arredondarPsicologico(precoBrlDireto * 1.24),
    };
  } else {
    pricing = calcularPrecoBrasil(precoUsd, {
      cotacaoUsdBrl: usdRate,
      freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
      margemLucro: runtime.settings.profitMarginPercent / 100,
      icmsRate: runtime.settings.icmsRatePercent / 100,
    });
  }

  const defaultVar: ProductVariant = {
    id: `${pid}-default`,
    vid: pid,
    sku,
    nome: "Padrão",
    imagem,
    precoUsd,
    precoBrl: pricing.precoSugeridoBrl,
    estoque: Number(item.stock ?? 30) || 30,
    pricing,
  };

  return {
    id: pid,
    pid,
    sku,
    titulo,
    categoria,
    descricaoCurta:
      override?.descricaoPt ||
      (isAffiliateMode
        ? "Oferta direta da Banggood (Armazém China) com envio rastreado para o Brasil."
        : "Importado via Banggood (Armazém China) com envio rastreado e impostos inclusos."),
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
    precoUsd,
    precoBrl: pricing.precoSugeridoBrl,
    precoOriginalBrl: pricing.precoOriginalBrl,
    estoqueTotal: defaultVar.estoque,
    prazoEntrega: "14 a 28 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 34,
    badge: "Banggood",
    fonte: "banggood",
    fornecedorNome: "Banggood",
    fornecedorUrl: fornecedorUrl || undefined,
    linkAfiliado: isAffiliateMode ? fornecedorUrl : undefined,
    modoAfiliado: isAffiliateMode,
    custoMoeda: "USD",
    custoOriginal: precoUsd,
    pricing,
    variantes: [defaultVar],
  };
}

async function fetchBanggoodList(params: {
  session: { token: string; mode: BanggoodApiMode };
  catId?: string;
  keyword?: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const { prioritizeChinaLowCost, maxSourceCostUsd, blockedKeywords } =
    params.runtime.settings;

  const isAff = params.session.mode === "affiliate";
  const search = new URLSearchParams();

  if (isAff) {
    search.set("page", String(Math.max(1, params.page)));
    search.set("page_size", String(Math.min(params.size, 30)));
    search.set("lang", "en-GB");
    search.set("currency", "USD");
    if (params.catId) search.set("category_id", params.catId);
    if (params.keyword?.trim()) search.set("keyword", params.keyword.trim());
    if (prioritizeChinaLowCost) search.set("warehouse", "CN");
  } else {
    search.set("access_token", params.session.token);
    search.set("page", String(Math.max(1, params.page)));
    search.set("page_size", String(Math.min(params.size, 30)));
    search.set("lang", "en");
    search.set("currency", "USD");
    if (params.catId) search.set("cat_id", params.catId);
    if (params.keyword?.trim()) search.set("keyword", params.keyword.trim());
    if (prioritizeChinaLowCost) search.set("warehouse", "CN");
  }

  const endpoint = isAff
    ? `https://affapi.banggood.com/product/list?${search.toString()}`
    : `https://api.banggood.com/product/getProductList?${search.toString()}`;

  const resp = await fetch(endpoint, {
    headers: isAff
      ? { "access-token": params.session.token }
      : { Authorization: `Bearer ${params.session.token}` },
    next: { revalidate: 180 },
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    throw new Error(`Banggood list retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as {
    code?: number;
    msg?: string;
    message?: string;
    product_list?: Array<Record<string, unknown>>;
    result?: {
      product_list?: Array<Record<string, unknown>>;
      list?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>;
    data?: {
      product_list?: Array<Record<string, unknown>>;
      list?: Array<Record<string, unknown>>;
    } | Array<Record<string, unknown>>;
  };

  const rawItems =
    json.product_list ||
    (Array.isArray(json.result)
      ? json.result
      : json.result?.product_list || json.result?.list) ||
    (Array.isArray(json.data)
      ? json.data
      : json.data?.product_list || json.data?.list) ||
    [];

  if (
    rawItems.length === 0 &&
    typeof json.code === "number" &&
    json.code !== 0 &&
    json.code !== 200
  ) {
    throw new Error(
      json.msg || json.message || `Banggood retornou erro código ${json.code}`
    );
  }

  const filtered = rawItems
    .filter((item) => {
      const id = String(item.product_id || item.products_id || item.id || "");
      if (!id) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.product_title || ""),
          String(item.product_name || ""),
          String(item.products_name || ""),
          String(item.title || ""),
          String(item.cat_name || ""),
          String(item.category_name || ""),
          String(item.description || ""),
        ],
        blockedKeywords || []
      );
      return !blocked;
    })
    .map((item) =>
      mapBanggoodItemToProduct(
        item,
        params.runtime,
        params.session.mode,
        params.forcedCategoryPt
      )
    )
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
  const session = await getBanggoodSession();
  if (!session) return null;

  const cleanId = idRaw.replace(/^BG-/i, "").trim();
  if (!cleanId) return null;

  const url =
    session.mode === "affiliate"
      ? `https://affapi.banggood.com/product/detail?product_id=${encodeURIComponent(cleanId)}&lang=en-GB&currency=USD`
      : `https://api.banggood.com/product/getProductInfo?product_id=${encodeURIComponent(cleanId)}&access_token=${encodeURIComponent(session.token)}&lang=en&currency=USD`;

  const resp = await fetch(url, {
    headers:
      session.mode === "affiliate"
        ? { "access-token": session.token }
        : { Authorization: `Bearer ${session.token}` },
    next: { revalidate: 180 },
    signal: AbortSignal.timeout(7000),
  });
  if (!resp.ok) return null;

  const json = (await resp.json()) as Record<string, unknown>;
  const item =
    (json.result as Record<string, unknown> | undefined) ||
    (json.data as Record<string, unknown> | undefined) ||
    json;
  if (
    !item ||
    (!item.product_id && !item.products_id && !item.product_name && !item.product_title)
  ) {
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
    { ...item, product_id: item.product_id || item.products_id || cleanId },
    runtime,
    session.mode
  );
}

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
  const session = await getBanggoodSession();
  if (!session) return [];

  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    const byKeyword = await fetchBanggoodList({
      session,
      keyword: keyword.trim(),
      page,
      size,
      runtime,
    });
    if (byKeyword.length > 0) return byKeyword;

    const cats = await getBanggoodCategories(session, extraBlocked);
    const qLower = keyword.toLowerCase();
    const matchedCat =
      cats.find((c) => c.cat_name.toLowerCase().includes(qLower)) || cats[0];
    if (matchedCat) {
      const catItems = await fetchBanggoodList({
        session,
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

  // Busca categorias reais e mapeia para as Categorias Prioritárias do gestor
  const bgCategories = await getBanggoodCategories(session, extraBlocked);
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
    if (selectedTargets.length === 0) {
      for (const c of bgCategories.slice(0, 3)) {
        selectedTargets.push({ catId: c.cat_id, nomePt: c.cat_name });
      }
    }
  }

  // Se não trouxe categorias (ou affiliate list funciona direto sem catId), tenta lista direta
  if (selectedTargets.length === 0) {
    return fetchBanggoodList({
      session,
      page,
      size,
      runtime,
    });
  }

  const perTarget = Math.max(6, Math.ceil(size / selectedTargets.length));
  let firstError: Error | null = null;

  const settled = await Promise.allSettled(
    selectedTargets.map(async (target) => {
      const items = await fetchBanggoodList({
        session,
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

  if (combined.length === 0) {
    // Última tentativa sem cat_id para APIs que retornam lista geral
    try {
      const direct = await fetchBanggoodList({
        session,
        page,
        size,
        runtime,
      });
      if (direct.length > 0) return direct;
    } catch {
      // ignora
    }
    if (firstError) throw firstError;
  }

  return combined.slice(0, Math.max(size, curatedIds.length));
}

export async function createBanggoodOrder(params: {
  orderNumber: string;
  cliente: CheckoutCustomer;
  products: Array<{ productId: string; quantity: number }>;
}): Promise<{ banggoodOrderId: string }> {
  const session = await getBanggoodSession();
  if (!session || session.mode !== "dropship") {
    throw new Error("Banggood Dropshipping API não ativa para importação de pedido.");
  }

  const resp = await fetch("https://api.banggood.com/order/importOrder", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      access_token: session.token,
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
