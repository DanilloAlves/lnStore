import crypto from "crypto";
import { getPresetById, isBlockedProductContent } from "./content-filter";
import { arredondarPsicologico, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { PricingBreakdown, Product, ProductVariant } from "./types";

const ALIEXPRESS_API_URL = "https://api-sg.aliexpress.com/sync";

function getAliExpressCredentials(): {
  appKey: string;
  appSecret: string;
  trackingId: string;
} | null {
  const appKey = process.env.ALIEXPRESS_APP_KEY?.trim() || "";
  const appSecret = process.env.ALIEXPRESS_APP_SECRET?.trim() || "";
  const trackingId = process.env.ALIEXPRESS_TRACKING_ID?.trim() || "lnstore";
  if (appKey && appSecret) {
    return { appKey, appSecret, trackingId };
  }
  return null;
}

export function isAliExpressConfigured(): boolean {
  return Boolean(getAliExpressCredentials());
}

function formatAliTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function signAliExpressParams(params: Record<string, string>, appSecret: string): string {
  const sortedKeys = Object.keys(params).sort();
  const concatenated = sortedKeys.map((k) => `${k}${params[k]}`).join("");
  const base = `${appSecret}${concatenated}${appSecret}`;
  return crypto.createHash("md5").update(base, "utf8").digest("hex").toUpperCase();
}

async function callAliExpressMethod(
  method: string,
  businessParams: Record<string, string>
): Promise<Record<string, unknown>> {
  const creds = getAliExpressCredentials();
  if (!creds) throw new Error("Credenciais do AliExpress não configuradas.");

  const allParams: Record<string, string> = {
    method,
    app_key: creds.appKey,
    sign_method: "md5",
    timestamp: formatAliTimestamp(),
    v: "2.0",
    format: "json",
    tracking_id: creds.trackingId,
    ...businessParams,
  };

  allParams.sign = signAliExpressParams(allParams, creds.appSecret);

  const resp = await fetch(ALIEXPRESS_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
    },
    body: new URLSearchParams(allParams).toString(),
    next: { revalidate: 180 },
    signal: AbortSignal.timeout(7000),
  });

  if (!resp.ok) {
    throw new Error(`AliExpress API retornou HTTP ${resp.status}`);
  }

  const json = (await resp.json()) as Record<string, unknown>;
  if (json.error_response) {
    const errObj = json.error_response as Record<string, unknown>;
    throw new Error(String(errObj.msg || errObj.sub_msg || "Erro na API do AliExpress"));
  }
  return json;
}

function mapAliExpressItemToProduct(
  raw: Record<string, unknown>,
  runtime: EffectiveStoreRuntime,
  forcedCategoryPt?: string
): Product {
  const rawId = String(raw.product_id || "");
  const pid = `ALI-${rawId}`;
  const override =
    runtime.settings.cjCuratedOverrides[pid] ||
    runtime.settings.cjCuratedOverrides[rawId];

  const precoBaseBrl = Math.max(
    1,
    parseCJPriceUsd(raw.target_sale_price ?? raw.app_sale_price ?? raw.sale_price ?? 35)
  );
  const precoOrigRaw = parseCJPriceUsd(
    raw.target_original_price ?? raw.original_price ?? precoBaseBrl * 1.3
  );
  const usdRate = Math.max(1, runtime.exchangeRate.cotacaoEfetiva);
  const modoAfiliado = runtime.settings.aliexpressSalesMode !== "resale";

  const precoFinalBrl = modoAfiliado
    ? Math.round(precoBaseBrl * 100) / 100
    : arredondarPsicologico(
        precoBaseBrl * (1 + runtime.settings.profitMarginPercent / 100)
      );
  const precoOriginalBrl = Math.max(
    arredondarPsicologico(precoFinalBrl * 1.22),
    Math.round(precoOrigRaw * 100) / 100
  );
  const precoUsdEq = Math.round((precoBaseBrl / usdRate) * 100) / 100;

  const comissaoStr = String(raw.commission_rate || "0").replace("%", "");
  const comissaoPercent = Number(comissaoStr) || undefined;

  const pricing: PricingBreakdown = {
    custoProdutoUsd: precoUsdEq,
    freteEstimadoUsd: 0,
    cotacaoUsdBrl: usdRate,
    baseAduaneiraBrl: precoBaseBrl,
    impostoImportacaoBrl: 0,
    icmsBrl: 0,
    impostosTotaisBrl: 0,
    custoTotalComImpostosBrl: precoBaseBrl,
    margemLucroPercent: modoAfiliado
      ? comissaoPercent || 7
      : runtime.settings.profitMarginPercent,
    precoSugeridoBrl: precoFinalBrl,
    precoOriginalBrl,
  };

  const imgList: string[] = [];
  const mainImg = String(raw.product_main_image_url || "");
  if (mainImg.startsWith("http")) imgList.push(mainImg);
  const smallObj = raw.product_small_image_urls as { string?: string[] } | string[] | undefined;
  const smallArr = Array.isArray(smallObj) ? smallObj : smallObj?.string || [];
  for (const u of smallArr) {
    if (typeof u === "string" && u.startsWith("http") && !imgList.includes(u)) {
      imgList.push(u);
    }
  }
  const imagemPrincipal = imgList[0] || "/images/products/suporte-magnetico.jpg";
  const linkAfiliado =
    String(raw.promotion_link || raw.product_detail_url || "") || undefined;
  const titulo = override?.tituloPt || String(raw.product_title || "Oferta AliExpress");
  const categoria =
    override?.categoriaPt ||
    forcedCategoryPt ||
    String(raw.second_level_category_name || raw.first_level_category_name || "AliExpress");

  const evalRate = Number(String(raw.evaluate_rate || "96").replace("%", ""));
  const avaliacao =
    Number.isFinite(evalRate) && evalRate > 0
      ? Math.round((Math.min(100, evalRate) / 20) * 10) / 10
      : 4.8;

  const defaultVariant: ProductVariant = {
    id: `${pid}-default`,
    vid: pid,
    sku: pid,
    nome: "Padrão",
    imagem: imagemPrincipal,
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
      "Oferta direto da China via AliExpress (Remessa Conforme Brasil) com entrega rastreada.",
    descricaoCompleta:
      override?.descricaoPt ||
      "Produto importado selecionado no AliExpress com preço competitivo em Reais, entrega internacional rastreada e proteção ao comprador.",
    especificacoes: [
      `Fornecedor: AliExpress China (ID ${rawId})`,
      "Programa Remessa Conforme Brasil • Entrega rastreada",
      modoAfiliado
        ? "Oferta direta com preço original AliExpress"
        : "Venda direta pela LNStore (Pix ou Cartão)",
    ],
    imagemPrincipal,
    galeria: imgList.length > 0 ? imgList.slice(0, 6) : [imagemPrincipal],
    precoUsd: precoUsdEq,
    precoBrl: precoFinalBrl,
    precoOriginalBrl,
    estoqueTotal: 100,
    prazoEntrega: "10 a 20 dias corridos",
    avaliacao,
    totalAvaliacoes: Number(raw.lastest_volume || 64) || 64,
    badge: "AliExpress",
    fonte: "aliexpress",
    fornecedorNome: "AliExpress",
    fornecedorUrl: String(raw.product_detail_url || linkAfiliado || "") || undefined,
    linkAfiliado,
    modoAfiliado,
    comissaoEstimadaPercent: comissaoPercent,
    custoMoeda: "BRL",
    custoOriginal: precoBaseBrl,
    pricing,
    variantes: [defaultVariant],
  };
}

function extractAliProductsList(json: Record<string, unknown>, responseKey: string): Array<Record<string, unknown>> {
  const root = json[responseKey] as Record<string, unknown> | undefined;
  const respResult = root?.resp_result as Record<string, unknown> | undefined;
  const result = respResult?.result as Record<string, unknown> | undefined;
  const productsWrap = result?.products as { product?: Array<Record<string, unknown>> } | undefined;
  return Array.isArray(productsWrap?.product) ? productsWrap.product : [];
}

async function fetchAliExpressByKeyword(params: {
  keyword: string;
  page: number;
  size: number;
  runtime: EffectiveStoreRuntime;
  forcedCategoryPt?: string;
}): Promise<Product[]> {
  const json = await callAliExpressMethod("aliexpress.affiliate.product.query", {
    keywords: params.keyword.trim(),
    target_currency: "BRL",
    target_language: "PT",
    ship_to_country: "BR",
    sort: params.runtime.settings.prioritizeChinaLowCost
      ? "SALE_PRICE_ASC"
      : "LAST_VOLUME_DESC",
    page_no: String(Math.max(1, params.page)),
    page_size: String(Math.min(params.size, 24)),
  });

  const rawItems = extractAliProductsList(
    json,
    "aliexpress_affiliate_product_query_response"
  );
  const extraBlocked = params.runtime.settings.blockedKeywords || [];
  const maxCostBrl =
    params.runtime.settings.maxSourceCostUsd > 0
      ? params.runtime.settings.maxSourceCostUsd * params.runtime.exchangeRate.cotacaoEfetiva
      : 0;

  const mapped = rawItems
    .filter((item) => {
      if (!item.product_id || !item.product_title) return false;
      return !isBlockedProductContent(
        [
          String(item.product_title || ""),
          String(item.first_level_category_name || ""),
          String(item.second_level_category_name || ""),
        ],
        extraBlocked
      );
    })
    .map((item) => mapAliExpressItemToProduct(item, params.runtime, params.forcedCategoryPt))
    .filter((p) => (maxCostBrl > 0 ? (p.custoOriginal || p.precoBrl) <= maxCostBrl : true));

  if (params.runtime.settings.prioritizeChinaLowCost) {
    mapped.sort((a, b) => a.precoBrl - b.precoBrl);
  }

  return mapped;
}

export async function getAliExpressProductById(
  idRaw: string,
  runtime: EffectiveStoreRuntime
): Promise<Product | null> {
  if (!isAliExpressConfigured()) return null;
  const numericId = idRaw.replace(/^ALI-/i, "").replace(/\D/g, "");
  if (!numericId) return null;

  const json = await callAliExpressMethod("aliexpress.affiliate.productdetail.get", {
    product_ids: numericId,
    target_currency: "BRL",
    target_language: "PT",
    country: "BR",
  });

  const list = extractAliProductsList(
    json,
    "aliexpress_affiliate_productdetail_get_response"
  );
  const raw = list[0];
  if (!raw || !raw.product_id) return null;

  if (
    isBlockedProductContent(
      [
        String(raw.product_title || ""),
        String(raw.first_level_category_name || ""),
        String(raw.second_level_category_name || ""),
      ],
      runtime.settings.blockedKeywords || []
    )
  ) {
    return null;
  }

  return mapAliExpressItemToProduct(raw, runtime);
}

export async function searchAliExpressProducts(params: {
  keyword?: string;
  page?: number;
  size?: number;
  ignoreCurated?: boolean;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isAliExpressConfigured()) return [];

  const { runtime, keyword, page = 1, size = 12, ignoreCurated = false } = params;
  const extraBlocked = runtime.settings.blockedKeywords || [];

  if (keyword?.trim()) {
    if (isBlockedProductContent([keyword], extraBlocked)) return [];
    return fetchAliExpressByKeyword({
      keyword: keyword.trim(),
      page,
      size,
      runtime,
    });
  }

  const combined: Product[] = [];
  const seen = new Set<string>();

  const curatedIds = runtime.settings.curatedAliExpressIds || [];
  if (!ignoreCurated && curatedIds.length > 0) {
    const settled = await Promise.allSettled(
      curatedIds.map((id) => getAliExpressProductById(id, runtime))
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
        const kw = preset.ptKeywords[0] || preset.cjKeywords[0] || preset.nomePt;
        const found = await fetchAliExpressByKeyword({
          keyword: kw,
          page,
          size: perCat + 3,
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
