import { getServerConfig } from "./config";
import { getPresetById, isBlockedProductContent } from "./content-filter";
import { calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import {
  getEffectiveStoreRuntime,
  type EffectiveStoreRuntime,
} from "./store-settings";
import type {
  CheckoutCustomer,
  FreightOption,
  Product,
  ProductVariant,
  TrackingEvent,
  TrackingResult,
} from "./types";
import { apenasDigitos } from "./validators";

interface CJTokenCache {
  token: string;
  expiresAt: number;
}

let tokenCache: CJTokenCache | null = null;

interface CJApiResponse<T> {
  code?: number;
  result?: boolean;
  message?: string;
  data?: T;
}

/**
 * Obtém o CJ-Access-Token usando CJ_ACCESS_TOKEN ou trocando CJ_API_KEY
 * via POST /api2.0/v1/authentication/getAccessToken (API v2.0 oficial).
 */
export async function getCJAccessToken(): Promise<string | null> {
  const cfg = getServerConfig();

  if (cfg.cjAccessToken) {
    return cfg.cjAccessToken;
  }

  if (!cfg.cjApiKey) {
    return null;
  }

  if (tokenCache && Date.now() < tokenCache.expiresAt - 60_000) {
    return tokenCache.token;
  }

  const resp = await fetch(`${cfg.cjBaseUrl}/authentication/getAccessToken`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey: cfg.cjApiKey }),
    cache: "no-store",
  });

  if (!resp.ok) {
    throw new Error(`Falha ao autenticar na CJ Dropshipping (HTTP ${resp.status})`);
  }

  const json = (await resp.json()) as CJApiResponse<{
    accessToken?: string;
    accessTokenExpiryDate?: string;
  }>;

  if (!json.result || !json.data?.accessToken) {
    throw new Error(json.message || "CJ API não retornou accessToken válido");
  }

  const parsedExpiry = json.data.accessTokenExpiryDate
    ? Date.parse(json.data.accessTokenExpiryDate)
    : NaN;

  tokenCache = {
    token: json.data.accessToken,
    expiresAt: Number.isFinite(parsedExpiry) ? parsedExpiry : Date.now() + 24 * 60 * 60 * 1000,
  };

  return tokenCache.token;
}

async function cjFetch<T>(
  path: string,
  options?: {
    method?: "GET" | "POST";
    body?: Record<string, unknown>;
    revalidate?: number;
  }
): Promise<T> {
  const cfg = getServerConfig();
  const token = await getCJAccessToken();

  if (!token) {
    throw new Error("Credenciais da CJ Dropshipping não configuradas");
  }

  const method = options?.method ?? "GET";
  const url = `${cfg.cjBaseUrl}${path}`;

  const resp = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "CJ-Access-Token": token,
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
    ...(options?.revalidate !== undefined
      ? { next: { revalidate: options.revalidate } }
      : { cache: "no-store" }),
  });

  let json: CJApiResponse<T> | null = null;
  try {
    json = (await resp.json()) as CJApiResponse<T>;
  } catch {
    json = null;
  }

  if (!resp.ok) {
    const detail = json?.message ? `: ${json.message}` : "";
    throw new Error(`Erro na CJ Dropshipping API (${resp.status}) em ${path}${detail}`);
  }

  if (!json || json.result === false || (typeof json.code === "number" && json.code !== 200)) {
    throw new Error(json?.message || `CJ API retornou código ${json?.code ?? resp.status}`);
  }

  return json.data as T;
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeImageList(raw: unknown, fallback?: string): string[] {
  const list: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && item.startsWith("http")) {
        list.push(item);
      }
    }
  } else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.startsWith("http")) {
            list.push(item);
          }
        }
      }
    } catch {
      if (raw.startsWith("http")) list.push(raw);
    }
  }
  if (list.length === 0 && fallback) {
    list.push(fallback);
  }
  return Array.from(new Set(list));
}

function buildPricingArgs(runtime: EffectiveStoreRuntime) {
  return {
    cotacaoUsdBrl: runtime.exchangeRate.cotacaoEfetiva,
    freteEstimadoUsd: runtime.settings.estimatedShippingUsd,
    margemLucro: runtime.settings.profitMarginPercent / 100,
    icmsRate: runtime.settings.icmsRatePercent / 100,
  };
}

function mapCJListItemToProduct(
  raw: Record<string, unknown>,
  runtime: EffectiveStoreRuntime,
  forcedCategoryPt?: string
): Product {
  const pid = String(raw.id || raw.pid || "");
  const sku = String(raw.sku || raw.productSku || pid);
  const override = runtime.settings.cjCuratedOverrides[pid];

  const titulo =
    override?.tituloPt ||
    String(raw.nameEn || raw.productNameEn || raw.name || "Produto Importado CJ");
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(raw.threeCategoryName || raw.twoCategoryName || raw.categoryName || "Importados CJ");
  const descricaoCurta =
    override?.descricaoPt ||
    "Produto selecionado diretamente da CJ Dropshipping com rastreio completo e impostos inclusos.";

  const precoUsd = parseCJPriceUsd(raw.sellPrice ?? raw.nowPrice ?? raw.sellprice ?? 8);
  const pricing = calcularPrecoBrasil(precoUsd, buildPricingArgs(runtime));
  const imagemPrincipal =
    String(raw.bigImage || raw.productImage || "") || "/images/products/suporte-magnetico.jpg";
  const estoqueTotal = Number(raw.warehouseInventoryNum ?? raw.listedNum ?? 50) || 50;

  const defaultVariant: ProductVariant = {
    id: `${pid}-default`,
    vid: String(raw.vid || pid),
    sku,
    nome: "Padrão",
    imagem: imagemPrincipal,
    precoUsd,
    precoBrl: pricing.precoSugeridoBrl,
    estoque: estoqueTotal,
    pricing,
  };

  return {
    id: pid,
    pid,
    sku,
    titulo,
    categoria,
    descricaoCurta,
    descricaoCompleta:
      override?.descricaoPt ||
      "Importado sob encomenda via CJ Dropshipping com rastreamento internacional até sua casa no Brasil.",
    especificacoes: [
      `Código CJ (PID): ${pid}`,
      `SKU: ${sku}`,
      "Envio internacional rastreado para todo o Brasil",
    ],
    imagemPrincipal,
    galeria: [imagemPrincipal],
    precoUsd,
    precoBrl: pricing.precoSugeridoBrl,
    precoOriginalBrl: pricing.precoOriginalBrl,
    estoqueTotal,
    prazoEntrega: "12 a 25 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 42,
    fonte: "cj",
    pricing,
    variantes: [defaultVariant],
  };
}

async function fetchCJListByKeyword(params: {
  keyword: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const { prioritizeChinaLowCost, maxSourceCostUsd } = params.runtime.settings;

  const search = new URLSearchParams();
  search.set("page", String(params.page));
  search.set("size", String(Math.min(params.size, 40)));
  if (params.keyword.trim()) {
    search.set("keyWord", params.keyword.trim());
  }
  // Prioriza estoque direto em armazéns da China (menor custo de fábrica e envio direto CN -> BR)
  if (prioritizeChinaLowCost) {
    search.set("countryCode", "CN");
  }
  if (maxSourceCostUsd > 0) {
    search.set("endSellPrice", String(maxSourceCostUsd));
  }

  const data = await cjFetch<{
    content?: Array<{ productList?: Array<Record<string, unknown>> }>;
    list?: Array<Record<string, unknown>>;
  }>(`/product/listV2?${search.toString()}`, { revalidate: 180 });

  const items: Array<Record<string, unknown>> = [];
  if (Array.isArray(data?.content)) {
    for (const block of data.content) {
      if (Array.isArray(block.productList)) {
        items.push(...block.productList);
      }
    }
  } else if (Array.isArray(data?.list)) {
    items.push(...data.list);
  }

  const extraBlocked = params.runtime.settings.blockedKeywords || [];

  const filtered = items
    .filter((item) => {
      if (!item.id && !item.pid) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.nameEn || ""),
          String(item.productNameEn || ""),
          String(item.name || ""),
          String(item.categoryName || ""),
          String(item.twoCategoryName || ""),
          String(item.threeCategoryName || ""),
        ],
        extraBlocked
      );
      return !blocked;
    })
    .map((item) => mapCJListItemToProduct(item, params.runtime, params.forcedCategoryPt))
    .filter((prod) => (maxSourceCostUsd > 0 ? prod.precoUsd <= maxSourceCostUsd : true));

  // Ordena pelo menor custo de fábrica (USD) quando priorizar baixo custo chinês estiver ativo
  if (prioritizeChinaLowCost) {
    filtered.sort((a, b) => a.precoUsd - b.precoUsd);
  }

  return filtered;
}

export async function searchCJProducts(params?: {
  keyword?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime?: EffectiveStoreRuntime;
}): Promise<Product[]> {
  const runtime = params?.runtime ?? (await getEffectiveStoreRuntime());
  const extraBlocked = runtime.settings.blockedKeywords || [];
  const targetSize = Math.min(params?.size ?? 12, 40);

  // 1. Se o usuário ou gestor digitou uma busca livre
  if (params?.keyword?.trim()) {
    // Bloqueia buscas explícitas por conteúdo adulto
    if (isBlockedProductContent([params.keyword], extraBlocked)) {
      return [];
    }
    return fetchCJListByKeyword({
      keyword: params.keyword.trim(),
      page: params.page ?? 1,
      size: targetSize,
      runtime,
    });
  }

  const combined: Product[] = [];
  const seenPids = new Set<string>();

  // 2. Primeiro carrega PIDs curados pelo gestor (prioridade máxima)
  const curatedPids = runtime.settings.cjCuratedPids;
  if (!params?.ignoreCurated && curatedPids.length > 0) {
    const settled = await Promise.allSettled(
      curatedPids.map((pid) => getCJProductById(pid, runtime))
    );
    for (const res of settled) {
      if (res.status === "fulfilled" && res.value && !seenPids.has(res.value.pid)) {
        seenPids.add(res.value.pid);
        combined.push({ ...res.value, destaque: true });
      }
    }

    if (runtime.settings.curatedOnlyMode && combined.length > 0) {
      return combined;
    }
  }

  // 3. Busca produtos seguindo as Categorias Prioritárias na ordem definida pelo gestor
  const priorityIds = runtime.settings.priorityCategories;
  if (!params?.ignoreCurated && priorityIds.length > 0) {
    const perCategoryLimit = Math.max(3, Math.ceil(targetSize / priorityIds.length));

    const categoryResults = await Promise.allSettled(
      priorityIds.map(async (catId) => {
        const preset = getPresetById(catId);
        if (!preset) return [];
        const kw = preset.cjKeywords[0] || "";
        const found = await fetchCJListByKeyword({
          keyword: kw,
          page: params?.page ?? 1,
          size: perCategoryLimit + 4,
          runtime,
          forcedCategoryPt: preset.nomePt,
        });
        return found.slice(0, perCategoryLimit);
      })
    );

    for (const res of categoryResults) {
      if (res.status === "fulfilled") {
        for (const prod of res.value) {
          if (!seenPids.has(prod.pid)) {
            seenPids.add(prod.pid);
            combined.push(prod);
          }
        }
      }
    }

    if (combined.length > 0) {
      return combined.slice(0, Math.max(targetSize, curatedPids.length));
    }
  }

  // 4. Fallback seguro: palavra-chave padrão (nunca puxa catálogo aleatório sem filtro)
  const fallbackKeyword = runtime.settings.cjDefaultKeyword.trim() || "home organizer";
  const fallbackProducts = await fetchCJListByKeyword({
    keyword: fallbackKeyword,
    page: params?.page ?? 1,
    size: targetSize,
    runtime,
  });

  for (const prod of fallbackProducts) {
    if (!seenPids.has(prod.pid)) {
      seenPids.add(prod.pid);
      combined.push(prod);
    }
  }

  return combined;
}

export async function getCJVariantStock(vid: string): Promise<number | null> {
  try {
    const data = await cjFetch<
      Array<{ totalInventoryNum?: number; storageNum?: number }> | { totalInventoryNum?: number }
    >(`/product/stock/queryByVid?vid=${encodeURIComponent(vid)}`, { revalidate: 120 });

    if (Array.isArray(data)) {
      return data.reduce(
        (sum, wh) => sum + Number(wh.totalInventoryNum ?? wh.storageNum ?? 0),
        0
      );
    }
    if (data && typeof data.totalInventoryNum === "number") {
      return data.totalInventoryNum;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getCJProductById(
  pid: string,
  providedRuntime?: EffectiveStoreRuntime
): Promise<Product | null> {
  const runtime = providedRuntime ?? (await getEffectiveStoreRuntime());
  const raw = await cjFetch<Record<string, unknown>>(
    `/product/query?pid=${encodeURIComponent(pid)}`,
    { revalidate: 180 }
  );

  if (!raw || !raw.pid) return null;

  // Bloqueio permanente contra conteúdo adulto/sexshop mesmo por acesso direto via URL/PID
  if (
    isBlockedProductContent(
      [
        String(raw.productNameEn || ""),
        String(raw.productName || ""),
        String(raw.categoryName || ""),
        stripHtml(String(raw.description || "")).slice(0, 600),
      ],
      runtime.settings.blockedKeywords || []
    )
  ) {
    return null;
  }

  const productPid = String(raw.pid);
  const override = runtime.settings.cjCuratedOverrides[productPid];
  const sku = String(raw.productSku || productPid);
  const titulo =
    override?.tituloPt ||
    String(raw.productNameEn || raw.productName || "Produto CJ Dropshipping");
  const categoria =
    override?.categoriaPt || String(raw.categoryName || "Importados CJ");
  const imagemPrincipal =
    String(raw.productImage || "") || "/images/products/suporte-magnetico.jpg";
  const galeria = normalizeImageList(raw.productImageSet, imagemPrincipal);
  const pricingArgs = buildPricingArgs(runtime);

  const rawVariants = Array.isArray(raw.variants)
    ? (raw.variants as Array<Record<string, unknown>>)
    : [];

  const variantes: ProductVariant[] =
    rawVariants.length > 0
      ? rawVariants.map((v, idx) => {
          const vid = String(v.vid || `${productPid}-${idx}`);
          const vUsd = parseCJPriceUsd(v.variantSellPrice ?? v.variantPrice ?? raw.sellPrice ?? 8);
          const vPricing = calcularPrecoBrasil(vUsd, pricingArgs);
          return {
            id: vid,
            vid,
            sku: String(v.variantSku || sku),
            nome: String(v.variantNameEn || v.variantKey || `Opção ${idx + 1}`),
            imagem: String(v.variantImage || imagemPrincipal),
            precoUsd: vUsd,
            precoBrl: vPricing.precoSugeridoBrl,
            estoque: Number(v.inventoryNum ?? 25) || 25,
            pricing: vPricing,
          };
        })
      : [
          (() => {
            const baseUsd = parseCJPriceUsd(raw.sellPrice ?? 8);
            const pricing = calcularPrecoBrasil(baseUsd, pricingArgs);
            return {
              id: `${productPid}-default`,
              vid: productPid,
              sku,
              nome: "Padrão",
              imagem: imagemPrincipal,
              precoUsd: baseUsd,
              precoBrl: pricing.precoSugeridoBrl,
              estoque: 25,
              pricing,
            };
          })(),
        ];

  // Consulta estoque em tempo real da primeira variante para enriquecer a página
  if (variantes[0]?.vid) {
    const liveStock = await getCJVariantStock(variantes[0].vid);
    if (liveStock !== null) {
      variantes[0].estoque = liveStock;
    }
  }

  const descLimpa =
    override?.descricaoPt ||
    (raw.description
      ? stripHtml(String(raw.description)).slice(0, 900)
      : "Produto importado sob encomenda via CJ Dropshipping com rastreio completo até o Brasil.");

  const mainVariant = variantes[0];
  const estoqueTotal = variantes.reduce((sum, v) => sum + v.estoque, 0);

  return {
    id: productPid,
    pid: productPid,
    sku,
    titulo,
    categoria,
    descricaoCurta: descLimpa.slice(0, 160),
    descricaoCompleta: descLimpa,
    especificacoes: [
      `Código CJ (PID): ${productPid}`,
      `SKU Principal: ${sku}`,
      raw.productWeight ? `Peso aproximado: ${raw.productWeight}g` : "Envio internacional rastreado",
      "Impostos de importação inclusos no preço final",
    ],
    imagemPrincipal,
    galeria,
    precoUsd: mainVariant.precoUsd,
    precoBrl: mainVariant.precoBrl,
    precoOriginalBrl: mainVariant.pricing.precoOriginalBrl,
    estoqueTotal,
    prazoEntrega: "12 a 25 dias corridos",
    avaliacao: 4.8,
    totalAvaliacoes: 56,
    fonte: "cj",
    pricing: mainVariant.pricing,
    variantes,
  };
}

export async function calculateCJFreight(params: {
  zip: string;
  products: Array<{ vid: string; quantity: number }>;
  subtotalBrl: number;
  freeShippingThresholdBrl: number;
  usdToBrl?: number;
}): Promise<FreightOption[]> {
  const runtime = await getEffectiveStoreRuntime();
  const usdToBrl = params.usdToBrl ?? runtime.exchangeRate.cotacaoEfetiva;

  const data = await cjFetch<Array<Record<string, unknown>>>("/logistic/freightCalculate", {
    method: "POST",
    body: {
      startCountryCode: "CN",
      endCountryCode: "BR",
      zip: apenasDigitos(params.zip),
      products: params.products,
    },
  });

  if (!Array.isArray(data) || data.length === 0) {
    return [];
  }

  const sorted = data
    .map((opt, idx) => {
      const logisticName = String(opt.logisticName || `CJ Envio ${idx + 1}`);
      const usd = parseCJPriceUsd(opt.logisticPrice ?? opt.logisticPriceCn ?? 0);
      const prazo = String(opt.logisticAging || "12-25");
      const rawBrl = Math.round(usd * usdToBrl * 100) / 100;
      const isFree = idx === 0 && params.subtotalBrl >= params.freeShippingThresholdBrl;
      return {
        id: `cj-${idx}-${logisticName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        nome: isFree ? `${logisticName} (Frete Grátis)` : logisticName,
        transportadoraCJ: logisticName,
        prazoDias: prazo.includes("dia") ? prazo : `${prazo} dias`,
        valorUsd: isFree ? 0 : usd,
        valorBrl: isFree ? 0 : rawBrl,
        gratis: isFree,
        fonte: "cj" as const,
      };
    })
    .sort((a, b) => a.valorBrl - b.valorBrl)
    .slice(0, 4);

  return sorted;
}

export async function createCJOrder(params: {
  orderNumber: string;
  cliente: CheckoutCustomer;
  logisticName: string;
  products: Array<{ vid: string; quantity: number }>;
  payType?: 2 | 3;
}): Promise<{
  cjOrderId: string;
  cjOrderStatus: string;
}> {
  const runtime = await getEffectiveStoreRuntime();
  const payType = params.payType ?? runtime.settings.cjOrderPayType;
  const cpfDigits = apenasDigitos(params.cliente.cpf);
  const phoneDigits = apenasDigitos(params.cliente.whatsapp);
  const phoneWithCountry = phoneDigits.startsWith("55") ? `+${phoneDigits}` : `+55${phoneDigits}`;

  const data = await cjFetch<Record<string, unknown>>("/shopping/order/createOrderV2", {
    method: "POST",
    body: {
      orderNumber: params.orderNumber,
      shippingCountry: "Brazil",
      shippingCountryCode: "BR",
      shippingProvince: params.cliente.estado,
      shippingCity: params.cliente.cidade,
      shippingCounty: params.cliente.bairro,
      shippingZip: apenasDigitos(params.cliente.cep),
      shippingAddress: `${params.cliente.rua}, ${params.cliente.numero}`,
      shippingAddress2: params.cliente.complemento || "",
      houseNumber: params.cliente.numero,
      shippingCustomerName: params.cliente.nomeCompleto,
      shippingPhone: phoneWithCountry,
      email: params.cliente.email,
      taxId: cpfDigits,
      consigneeID: cpfDigits,
      logisticName: params.logisticName || "CJPacket Ordinary",
      fromCountryCode: "CN",
      payType,
      products: params.products.map((p) => ({
        vid: p.vid,
        quantity: p.quantity,
      })),
    },
  });

  return {
    cjOrderId: String(data?.orderId || data?.cjOrderId || params.orderNumber),
    cjOrderStatus: String(data?.orderStatus || (payType === 2 ? "PAID" : "CREATED")),
  };
}

export async function getCJTracking(trackNumber: string): Promise<TrackingResult | null> {
  const data = await cjFetch<Array<Record<string, unknown>>>(
    `/logistic/trackInfo?trackNumber=${encodeURIComponent(trackNumber)}`,
    { revalidate: 60 }
  );

  if (!Array.isArray(data) || data.length === 0) {
    return null;
  }

  const item = data[0];
  const rawRoutes = Array.isArray(item.routes) ? (item.routes as Array<Record<string, unknown>>) : [];

  const eventos: TrackingEvent[] = rawRoutes.map((route, idx) => ({
    data: String(route.acceptTime || route.time || ""),
    local: String(route.acceptAddress || route.location || "Em trânsito internacional"),
    descricao: String(route.remark || route.info || "Atualização logística"),
    concluido: idx === 0,
  }));

  return {
    codigo: String(item.trackingNumber || trackNumber),
    transportadora: String(item.logisticName || "CJPacket / Correios"),
    statusAtual: String(item.trackingStatus || eventos[0]?.descricao || "Em trânsito"),
    origem: String(item.trackingFrom || "China (CJ Warehouse)"),
    destino: String(item.trackingTo || "Brasil"),
    fonte: "cj",
    eventos,
  };
}

function cleanUrlForCJ(rawUrl: string, maxLen = 200): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length <= maxLen) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const withoutQuery = `${parsed.origin}${parsed.pathname}`;
    return withoutQuery.slice(0, maxLen);
  } catch {
    return trimmed.slice(0, maxLen);
  }
}

/**
 * Solicita Sourcing na CJ Dropshipping para qualquer link externo (Alibaba, 1688.com ou Banggood).
 * Campos oficiais da CJ API v2.0: productName (obrigatório), productImage (obrigatório), productUrl (<= 200 chars).
 */
export async function createCJSourcingRequest(params: {
  sourceUrl: string;
  productName: string;
  productImage: string;
  priceUsd?: number;
  remark?: string;
}): Promise<{ sourcingId: string; status: string }> {
  const uid = `LNSRC-${Date.now().toString(36).toUpperCase()}`;
  const cleanProductUrl = cleanUrlForCJ(params.sourceUrl, 200);
  const cleanImageUrl = cleanUrlForCJ(params.productImage, 200);

  const payload: Record<string, unknown> = {
    thirdProductId: uid,
    thirdVariantId: `${uid}-V1`,
    thirdProductSku: uid,
    productName: params.productName.trim().slice(0, 200),
    productImage: cleanImageUrl,
    productUrl: cleanProductUrl,
    remark: (
      params.remark?.trim() ||
      `Sourcing LNStore BR. Ref: ${cleanProductUrl}`
    ).slice(0, 200),
    acceptSimilar: 1,
  };

  if (params.priceUsd && Number.isFinite(params.priceUsd) && params.priceUsd > 0) {
    payload.price = String(Math.round(params.priceUsd * 100) / 100);
  }

  const data = await cjFetch<Record<string, unknown>>("/product/sourcing/create", {
    method: "POST",
    body: payload,
  });

  return {
    sourcingId: String(data?.cjSourcingId || data?.sourcingId || data?.id || uid),
    status: String(data?.status || "PENDING_REVIEW"),
  };
}
