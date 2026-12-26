import { get1688ProductById, is1688Configured } from "./1688-client";
import { getAliExpressProductById, isAliExpressConfigured } from "./aliexpress-client";
import { getBanggoodProductById, isBanggoodConfigured } from "./banggood-client";
import {
  extractShopeeItemIdFromUrl,
  getShopeeProductById,
  isShopeeConfigured,
  resolveShopeeItemIdFromUrl,
} from "./shopee-client";
import {
  getEffectiveStoreRuntime,
  saveManagerSettings,
  type CustomSupplierProduct,
  type EffectiveStoreRuntime,
  type ManagerSettings,
  type StorageBackend,
} from "./store-settings";

export interface ProductPriceCheckOutcome {
  id: string;
  titulo: string;
  fonte: CustomSupplierProduct["fonte"];
  custoMoeda: CustomSupplierProduct["custoMoeda"];
  precoAnterior: number;
  precoNovo: number;
  status: "atualizado" | "ok" | "bloqueado" | "erro" | "sem_link";
  origem?: "api_oficial" | "html";
  mensagem: string;
}

export interface BatchPriceSyncSummary {
  totalVerificados: number;
  atualizados: number;
  semAlteracao: number;
  bloqueados: number;
  erros: number;
  semLink: number;
  executadoEm: string;
  resultados: ProductPriceCheckOutcome[];
  settings: ManagerSettings;
  storageBackend: StorageBackend;
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaTag(html: string, attrName: string, attrValue: string): string | null {
  const rx1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrValue}["'][^>]+content=["']([^"']+)["']`,
    "i"
  );
  const rx2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrValue}["']`,
    "i"
  );
  const match = html.match(rx1) || html.match(rx2);
  return match?.[1] ? decodeEntities(match[1]) : null;
}

function parseNumericPrice(raw: string): number | null {
  const cleaned = raw.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return null;
  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    // Ex.: 1.299,90 vs 1,299.90
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts[parts.length - 1].length <= 2) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  }
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0.5 || n > 50000) return null;
  return Math.round(n * 100) / 100;
}

function extractPriceFromJsonLd(html: string): { price?: number; currency?: string } {
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const obj of items) {
        if (!obj || typeof obj !== "object") continue;
        const typeStr = String(obj["@type"] || "").toLowerCase();
        if (!typeStr.includes("product")) continue;
        const offers = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
        const rawPrice = offers?.price ?? offers?.lowPrice ?? obj.price;
        if (rawPrice !== undefined && rawPrice !== null) {
          const price = parseNumericPrice(String(rawPrice));
          if (price) {
            return {
              price,
              currency: offers?.priceCurrency
                ? String(offers.priceCurrency).toUpperCase()
                : undefined,
            };
          }
        }
      }
    } catch {
      // ignora JSON-LD inválido
    }
  }
  return {};
}

function isAntiBotPage(html: string): boolean {
  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = (titleMatch?.[1] || "").toLowerCase();
  if (
    title.includes("faça login") ||
    title.includes("captcha") ||
    title.includes("just a moment") ||
    title.includes("access denied") ||
    title.includes("robot check") ||
    title === "shopee brasil"
  ) {
    return true;
  }
  if (/verify\.shopee|captcha|cf-browser-verification|punish\?x5secdata/i.test(html)) {
    return true;
  }
  return false;
}

async function fetchResolvedPage(url: string): Promise<{
  finalUrl: string;
  html: string;
  blocked: boolean;
}> {
  let finalUrl = url;
  let html = "";
  let blocked = false;

  const uaStrategies = [
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "WhatsApp/2.23.20.0 A",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  ];

  for (const ua of uaStrategies) {
    try {
      const resp = await fetch(finalUrl, {
        headers: {
          "User-Agent": ua,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
        },
        redirect: "follow",
        signal: AbortSignal.timeout(5500),
      });
      if (resp.url) finalUrl = resp.url;
      if (resp.ok) {
        const text = await resp.text();
        if (text.length > html.length) {
          html = text;
        }
        const hasStructured =
          /application\/ld\+json/i.test(text) ||
          /product:price:amount|og:price:amount/i.test(text);
        if (hasStructured && !isAntiBotPage(text)) {
          blocked = false;
          break;
        }
      } else {
        blocked = true;
      }
    } catch {
      blocked = true;
    }
  }

  return { finalUrl, html, blocked };
}

function extractAliExpressItemId(url: string): string | null {
  const match =
    url.match(/\/item\/(\d+)\.html/i) || url.match(/[?&]itemId=(\d+)/i);
  return match?.[1] || null;
}

function extractBanggoodProductId(url: string): string | null {
  const match =
    url.match(/-p-(\d+)\.html/i) || url.match(/[?&]products_id=(\d+)/i);
  return match?.[1] || null;
}

function extract1688OfferId(url: string): string | null {
  const match = url.match(/\/offer\/(\d+)\.html/i);
  return match?.[1] || null;
}

function extractHtmlPriceForCurrency(
  html: string,
  expectedCurrency: CustomSupplierProduct["custoMoeda"]
): number | null {
  // 1. JSON-LD (mais confiável)
  const ld = extractPriceFromJsonLd(html);
  if (ld.price) {
    if (!ld.currency || ld.currency === expectedCurrency) {
      return ld.price;
    }
  }

  // 2. Meta tags de preço
  const metaPrice =
    extractMetaTag(html, "property", "product:price:amount") ||
    extractMetaTag(html, "property", "og:price:amount") ||
    extractMetaTag(html, "name", "twitter:data1");
  const metaCurrency = (
    extractMetaTag(html, "property", "product:price:currency") ||
    extractMetaTag(html, "property", "og:price:currency") ||
    ""
  ).toUpperCase();

  if (metaPrice && (!metaCurrency || metaCurrency === expectedCurrency)) {
    const parsed = parseNumericPrice(metaPrice);
    if (parsed) return parsed;
  }

  // 3. og:description / description com símbolo da moeda esperada
  const metaDesc =
    extractMetaTag(html, "property", "og:description") ||
    extractMetaTag(html, "name", "description") ||
    "";

  if (expectedCurrency === "BRL") {
    const m =
      metaDesc.match(/R\$\s?(\d{1,4}(?:\.\d{3})*,\d{2})/) ||
      html.match(/R\$\s?(\d{1,4}(?:\.\d{3})*,\d{2})/);
    if (m?.[1]) return parseNumericPrice(m[1]);
  } else if (expectedCurrency === "USD") {
    const m =
      metaDesc.match(/US\$\s?(\d{1,4}(?:,\d{3})*\.\d{2})/) ||
      html.match(/US\$\s?(\d{1,4}(?:,\d{3})*\.\d{2})/);
    if (m?.[1]) return parseNumericPrice(m[1]);
  } else if (expectedCurrency === "CNY") {
    const m =
      metaDesc.match(/[¥￥]\s?(\d{1,5}(?:\.\d{1,2})?)/) ||
      html.match(/[¥￥]\s?(\d{1,5}(?:\.\d{1,2})?)/);
    if (m?.[1]) return parseNumericPrice(m[1]);
  }

  return null;
}

async function checkSingleProductPrice(
  item: CustomSupplierProduct,
  runtime: EffectiveStoreRuntime
): Promise<{
  updatedItem: CustomSupplierProduct;
  outcome: ProductPriceCheckOutcome;
}> {
  const nowIso = new Date().toISOString();
  const url = (item.fornecedorUrl || "").trim();

  if (!url || (!url.startsWith("http://") && !url.startsWith("https://"))) {
    return {
      updatedItem: item,
      outcome: {
        id: item.id,
        titulo: item.titulo,
        fonte: item.fonte,
        custoMoeda: item.custoMoeda,
        precoAnterior: item.custoOriginal,
        precoNovo: item.custoOriginal,
        status: "sem_link",
        mensagem: "Sem link do fornecedor cadastrado.",
      },
    };
  }

  // Tenta extrair IDs já na URL original antes mesmo de baixar HTML
  let resolvedUrl = url;
  let html = "";
  let fetchBlocked = false;

  const tryOfficialApi = async (
    targetUrl: string,
    allowRedirectResolve = false
  ): Promise<{ price: number; moeda: CustomSupplierProduct["custoMoeda"] } | null> => {
    if (item.fonte === "shopee" && isShopeeConfigured()) {
      let itemId = extractShopeeItemIdFromUrl(targetUrl);
      if (!itemId && allowRedirectResolve) {
        const resolved = await resolveShopeeItemIdFromUrl(targetUrl);
        itemId = resolved.itemId;
      }
      if (itemId) {
        try {
          const prod = await getShopeeProductById(itemId, runtime);
          const p = prod?.custoOriginal ?? prod?.precoBrl;
          if (p && p > 0) return { price: Math.round(p * 100) / 100, moeda: "BRL" };
        } catch {
          // fallback para HTML
        }
      }
    }

    if (item.fonte === "aliexpress" && isAliExpressConfigured()) {
      const itemId = extractAliExpressItemId(targetUrl);
      if (itemId) {
        try {
          const prod = await getAliExpressProductById(itemId, runtime);
          const p = prod?.custoOriginal ?? prod?.precoBrl;
          if (p && p > 0) return { price: Math.round(p * 100) / 100, moeda: "BRL" };
        } catch {
          // fallback para HTML
        }
      }
    }

    if (item.fonte === "banggood" && isBanggoodConfigured()) {
      const pid = extractBanggoodProductId(targetUrl);
      if (pid) {
        try {
          const prod = await getBanggoodProductById(pid, runtime);
          const p =
            item.custoMoeda === "BRL"
              ? prod?.precoBrl
              : prod?.custoOriginal ?? prod?.precoUsd;
          if (p && p > 0) {
            return { price: Math.round(p * 100) / 100, moeda: item.custoMoeda };
          }
        } catch {
          // fallback para HTML
        }
      }
    }

    if (item.fonte === "1688" && is1688Configured()) {
      const offerId = extract1688OfferId(targetUrl);
      if (offerId) {
        try {
          const prod = await get1688ProductById(offerId, runtime);
          const p =
            item.custoMoeda === "CNY"
              ? prod?.custoOriginal
              : item.custoMoeda === "USD"
                ? prod?.precoUsd
                : prod?.precoBrl;
          if (p && p > 0) {
            return { price: Math.round(p * 100) / 100, moeda: item.custoMoeda };
          }
        } catch {
          // fallback para HTML
        }
      }
    }

    return null;
  };

  // 1. Tenta API oficial direto pela URL original (resolvendo links curtos s.shopee.com.br via Location header)
  let apiResult = await tryOfficialApi(url, true);
  let detectedPrice: number | null = apiResult?.price ?? null;
  let origem: "api_oficial" | "html" | undefined = apiResult ? "api_oficial" : undefined;

  // 2. Se não encontrou via URL direta (ex.: link curto s.shopee.com.br), resolve redirect e baixa HTML
  if (!detectedPrice) {
    const fetched = await fetchResolvedPage(url);
    resolvedUrl = fetched.finalUrl || url;
    html = fetched.html;
    fetchBlocked = fetched.blocked;

    // Se o redirect revelou a URL completa, tenta API oficial novamente
    if (resolvedUrl !== url) {
      apiResult = await tryOfficialApi(resolvedUrl);
      if (apiResult) {
        detectedPrice = apiResult.price;
        origem = "api_oficial";
      }
    }
  }

  // 3. Se ainda não obteve pela API oficial, extrai do HTML/JSON-LD/Meta
  if (!detectedPrice && html && !isAntiBotPage(html)) {
    const htmlPrice = extractHtmlPriceForCurrency(html, item.custoMoeda);
    if (htmlPrice) {
      detectedPrice = htmlPrice;
      origem = "html";
    }
  }

  if (!detectedPrice) {
    const reason =
      item.fonte === "shopee" && !isShopeeConfigured()
        ? "Shopee bloqueou a leitura pelo servidor (sem Open API). Use o favorito 'Enviar p/ LNStore' ou configure SHOPEE_APP_ID."
        : fetchBlocked || (html && isAntiBotPage(html))
          ? "A loja bloqueou a leitura automática pelo servidor (anti-bot)."
          : "Não foi possível localizar o preço automaticamente nesta página.";

    return {
      updatedItem: {
        ...item,
        ultimaVerificacaoPreco: nowIso,
        ultimoStatusPreco: "bloqueado",
        ultimoErroPreco: reason,
      },
      outcome: {
        id: item.id,
        titulo: item.titulo,
        fonte: item.fonte,
        custoMoeda: item.custoMoeda,
        precoAnterior: item.custoOriginal,
        precoNovo: item.custoOriginal,
        status: "bloqueado",
        mensagem: reason,
      },
    };
  }

  const diff = Math.abs(detectedPrice - item.custoOriginal);
  const changed = diff >= 0.01;

  if (changed) {
    return {
      updatedItem: {
        ...item,
        precoAnterior: item.custoOriginal,
        custoOriginal: detectedPrice,
        ultimaVerificacaoPreco: nowIso,
        ultimoStatusPreco: "atualizado",
        ultimoErroPreco: undefined,
      },
      outcome: {
        id: item.id,
        titulo: item.titulo,
        fonte: item.fonte,
        custoMoeda: item.custoMoeda,
        precoAnterior: item.custoOriginal,
        precoNovo: detectedPrice,
        status: "atualizado",
        origem,
        mensagem: `Preço atualizado (${item.custoOriginal.toFixed(2)} → ${detectedPrice.toFixed(2)})`,
      },
    };
  }

  return {
    updatedItem: {
      ...item,
      ultimaVerificacaoPreco: nowIso,
      ultimoStatusPreco: "ok",
      ultimoErroPreco: undefined,
    },
    outcome: {
      id: item.id,
      titulo: item.titulo,
      fonte: item.fonte,
      custoMoeda: item.custoMoeda,
      precoAnterior: item.custoOriginal,
      precoNovo: item.custoOriginal,
      status: "ok",
      origem,
      mensagem: "Preço conferido e sem alteração.",
    },
  };
}

/**
 * Sincroniza preços dos produtos publicados (todos ativos ou apenas um ID específico).
 */
export async function syncCustomProductsPrices(options?: {
  productId?: string;
  onlyActive?: boolean;
}): Promise<BatchPriceSyncSummary> {
  const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
  const allProducts = runtime.settings.customSupplierProducts;
  const onlyActive = options?.onlyActive !== false;

  const targetIds = new Set(
    allProducts
      .filter((p) => {
        if (options?.productId) return p.id === options.productId;
        return onlyActive ? p.ativo !== false : true;
      })
      .map((p) => p.id)
  );

  const updatedMap = new Map<string, CustomSupplierProduct>();
  const outcomes: ProductPriceCheckOutcome[] = [];

  const targets = allProducts.filter((p) => targetIds.has(p.id));
  const batchSize = 4;

  for (let i = 0; i < targets.length; i += batchSize) {
    const chunk = targets.slice(i, i + batchSize);
    const settled = await Promise.all(
      chunk.map((item) => checkSingleProductPrice(item, runtime))
    );
    for (const res of settled) {
      updatedMap.set(res.updatedItem.id, res.updatedItem);
      outcomes.push(res.outcome);
    }
  }

  const nextProducts = allProducts.map((p) => updatedMap.get(p.id) ?? p);
  const nowIso = new Date().toISOString();

  const saved = await saveManagerSettings({
    customSupplierProducts: nextProducts,
    lastPriceSyncAt: nowIso,
  });

  return {
    totalVerificados: outcomes.length,
    atualizados: outcomes.filter((o) => o.status === "atualizado").length,
    semAlteracao: outcomes.filter((o) => o.status === "ok").length,
    bloqueados: outcomes.filter((o) => o.status === "bloqueado").length,
    erros: outcomes.filter((o) => o.status === "erro").length,
    semLink: outcomes.filter((o) => o.status === "sem_link").length,
    executadoEm: nowIso,
    resultados: outcomes,
    settings: saved.settings,
    storageBackend: saved.storageBackend,
  };
}
