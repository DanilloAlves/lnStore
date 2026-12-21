import { isBlockedProductContent } from "./content-filter";
import { calcularPrecoBrasil, parseCJPriceUsd } from "./pricing";
import type { EffectiveStoreRuntime } from "./store-settings";
import type { Product, ProductVariant } from "./types";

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

/**
 * Busca produtos na Banggood Dropshipping API (api.banggood.com) aplicando
 * o filtro anti-sexshop e a precificação automática Brasil.
 */
export async function searchBanggoodProducts(params: {
  keyword: string;
  page?: number;
  size?: number;
  runtime: EffectiveStoreRuntime;
}): Promise<Product[]> {
  if (!isBanggoodConfigured()) return [];
  const token = await getBanggoodAccessToken();
  if (!token) return [];

  const search = new URLSearchParams({
    access_token: token,
    page: String(params.page ?? 1),
    page_size: String(Math.min(params.size ?? 12, 30)),
    lang: "en",
    currency: "USD",
  });
  if (params.keyword.trim()) {
    search.set("keyword", params.keyword.trim());
  }

  const resp = await fetch(
    `https://api.banggood.com/product/getProductList?${search.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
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
  const extraBlocked = params.runtime.settings.blockedKeywords || [];

  return rawItems
    .filter((item) => {
      const id = String(item.product_id || item.id || "");
      if (!id) return false;
      const blocked = isBlockedProductContent(
        [
          String(item.product_name || item.title || ""),
          String(item.cat_name || item.category_name || ""),
          String(item.description || ""),
        ],
        extraBlocked
      );
      return !blocked;
    })
    .map((item) => {
      const pid = `BG-${String(item.product_id || item.id)}`;
      const sku = String(item.sku || pid);
      const titulo = String(item.product_name || item.title || "Produto Banggood");
      const categoria = String(item.cat_name || item.category_name || "Banggood");
      const precoUsd = parseCJPriceUsd(item.product_price ?? item.price ?? 10);
      const pricing = calcularPrecoBrasil(precoUsd, {
        cotacaoUsdBrl: params.runtime.exchangeRate.cotacaoEfetiva,
        freteEstimadoUsd: params.runtime.settings.estimatedShippingUsd,
        margemLucro: params.runtime.settings.profitMarginPercent / 100,
        icmsRate: params.runtime.settings.icmsRatePercent / 100,
      });

      const imagem =
        String(item.img || item.image || item.product_img || "") ||
        "/images/products/suporte-magnetico.jpg";
      const fornecedorUrl = String(item.product_url || item.url || "");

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
          "Importado via Banggood Dropshipping com rastreio internacional e impostos inclusos.",
        descricaoCompleta:
          String(item.description || "") ||
          "Produto selecionado diretamente da Banggood com acompanhamento pelo WhatsApp e rastreamento completo.",
        especificacoes: [
          `Fornecedor: Banggood (${pid})`,
          `SKU: ${sku}`,
          "Impostos de importação inclusos no preço final",
        ],
        imagemPrincipal: imagem,
        galeria: [imagem],
        precoUsd,
        precoBrl: pricing.precoSugeridoBrl,
        precoOriginalBrl: pricing.precoOriginalBrl,
        estoqueTotal: defaultVar.estoque,
        prazoEntrega: "14 a 28 dias corridos",
        avaliacao: 4.8,
        totalAvaliacoes: 34,
        badge: "Banggood",
        fonte: "banggood" as const,
        fornecedorNome: "Banggood",
        fornecedorUrl: fornecedorUrl || undefined,
        custoMoeda: "USD" as const,
        custoOriginal: precoUsd,
        pricing,
        variantes: [defaultVar],
      };
    });
}
