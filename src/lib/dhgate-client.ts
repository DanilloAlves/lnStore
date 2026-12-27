import { normalizeToStoreCategory } from "./categories";
import { isBlockedProductContent } from "./content-filter";
import type { CustomSupplierProduct, EffectiveStoreRuntime } from "./store-settings";

export interface DhgateOAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scope?: string;
  updatedAt: string;
}

export interface DhgatePublicStatus {
  configured: boolean;
  hasAffiliateId: boolean;
  affiliateIdMasked?: string;
  authorized: boolean;
  expiresAt?: string;
  expired?: boolean;
  authorizeUrl?: string;
  redirectUri: string;
}

export interface DhgateAffiliateOrder {
  orderNumber: string;
  orderCreateTime: string;
  verifyStatus: string;
  commissionTotalEst: number;
  commissionTotalCon: number | null;
  productSubTotal: number;
  failedReason?: string | null;
  items?: Array<{
    skuid?: string;
    spuid?: string;
    productTitle?: string;
    netUnitPrice?: number;
    quantity?: number;
    commissionRate?: number;
    commissionSku?: number;
  }>;
}

const DHGATE_OAUTH_AUTHORIZE_URL = "https://secure.dhgate.com/dop/oauth2/authorize";
const DHGATE_OAUTH_TOKEN_URL = "https://secure.dhgate.com/dop/oauth2/access_token";
const DHGATE_API_ROUTERS = [
  "https://api.dhgate.com/dop/router",
  "http://api.dhgate.com/dop/router",
];

export function getDhgateCredentials(): {
  appKey: string;
  appSecret: string;
  redirectUri: string;
  affiliateId: string;
} | null {
  const appKey = process.env.DHGATE_APP_KEY?.trim() || "";
  const appSecret = process.env.DHGATE_APP_SECRET?.trim() || "";
  if (!appKey || !appSecret) return null;

  const redirectUri =
    process.env.DHGATE_REDIRECT_URI?.trim() || "https://aff.dhgate.com/";
  const affiliateId = process.env.DHGATE_AFFILIATE_ID?.trim() || "";
  return { appKey, appSecret, redirectUri, affiliateId };
}

export function isDhgateConfigured(): boolean {
  return Boolean(getDhgateCredentials());
}

export function getDhgateAffiliateId(): string {
  return process.env.DHGATE_AFFILIATE_ID?.trim() || "";
}

export function getDhgateAuthorizeUrl(): string | null {
  const creds = getDhgateCredentials();
  if (!creds) return null;
  const params = new URLSearchParams({
    client_id: creds.appKey,
    response_type: "code",
    redirect_uri: creds.redirectUri,
    scope: "basic",
    state: "lnstore",
    display: "page",
  });
  return `${DHGATE_OAUTH_AUTHORIZE_URL}?${params.toString()}&force_login`;
}

export function getDhgatePublicStatus(
  tokens?: DhgateOAuthTokens | null
): DhgatePublicStatus {
  const creds = getDhgateCredentials();
  const affiliateId = getDhgateAffiliateId();
  const expiresMs = tokens?.expiresAt ? new Date(tokens.expiresAt).getTime() : 0;
  const hasToken = Boolean(tokens?.accessToken && tokens?.refreshToken);
  const expired = hasToken && expiresMs > 0 && Date.now() >= expiresMs;

  return {
    configured: Boolean(creds),
    hasAffiliateId: Boolean(affiliateId),
    affiliateIdMasked: affiliateId
      ? affiliateId.length > 4
        ? `${affiliateId.slice(0, 2)}***${affiliateId.slice(-2)}`
        : affiliateId
      : undefined,
    authorized: hasToken,
    expiresAt: tokens?.expiresAt,
    expired,
    authorizeUrl: getDhgateAuthorizeUrl() || undefined,
    redirectUri: creds?.redirectUri || "https://aff.dhgate.com/",
  };
}

/**
 * Aplica o formato oficial de link de afiliado DHgate (Appendix do guia DHgate):
 * bm|aff|yfaf|{affiliate_id}|{pid}|{click_id}|... (sempre terminando com "|").
 */
export function buildDhgateAffiliateUrl(
  rawUrl: string,
  overrideAffiliateId?: string
): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || !trimmed.startsWith("http")) return trimmed;

  const lower = trimmed.toLowerCase();
  if (!lower.includes("dhgate.com")) return trimmed;

  // Se já for um link de promoção com parâmetro f=bm|aff|yfaf|..., garante "|" no final
  if (/[?&]f=bm(?:\||%7c)aff(?:\||%7c)yfaf/i.test(trimmed)) {
    return trimmed.endsWith("|") || trimmed.endsWith("%7C") || trimmed.endsWith("%7c")
      ? trimmed
      : `${trimmed}|`;
  }

  const affiliateId = (overrideAffiliateId ?? getDhgateAffiliateId()).replace(/[^a-zA-Z0-9_-]/g, "");
  if (!affiliateId) return trimmed;

  const sep = trimmed.includes("?") ? "&" : "?";
  return `${trimmed}${sep}f=bm|aff|yfaf|${affiliateId}|lnstore||`;
}

/**
 * Extrai o `code` tanto se o usuário colou apenas o código quanto a URL inteira do navegador.
 */
export function extractDhgateAuthCode(rawInput: string): string {
  const trimmed = (rawInput || "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("code=")) {
    const match = trimmed.match(/[?&#]code=([^&#\s]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  }
  return trimmed;
}

function parseTokenResponse(
  json: Record<string, unknown>,
  fallbackRefreshToken?: string
): DhgateOAuthTokens {
  const accessToken = String(json.access_token || "").trim();
  const refreshToken = String(json.refresh_token || fallbackRefreshToken || "").trim();
  if (!accessToken) {
    const desc =
      String(json.error_description || json.error || json.message || "").trim() ||
      "DHgate não retornou access_token. Verifique se o code não expirou e se DHGATE_REDIRECT_URI confere com o app.";
    throw new Error(desc);
  }

  // Na documentação DHgate, expires_in pode vir em milissegundos (ex: 86400000) ou segundos (ex: 86400)
  const rawExpires = Number(json.expires_in || 0);
  let ttlMs = 24 * 60 * 60 * 1000;
  if (Number.isFinite(rawExpires) && rawExpires > 0) {
    ttlMs = rawExpires > 10_000_000 ? rawExpires : rawExpires * 1000;
  }

  return {
    accessToken,
    refreshToken,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    scope: json.scope ? String(json.scope) : "basic",
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Step 3 (seção 2.1.3 do PDF): Troca o Authorization Code pelo Access Token + Refresh Token.
 */
export async function exchangeDhgateAuthCode(rawCode: string): Promise<DhgateOAuthTokens> {
  const creds = getDhgateCredentials();
  if (!creds) {
    throw new Error(
      "Credenciais DHgate não configuradas. Cadastre DHGATE_APP_KEY e DHGATE_APP_SECRET na Vercel."
    );
  }

  const code = extractDhgateAuthCode(rawCode);
  if (!code) {
    throw new Error("Informe o Authorization Code obtido no Passo 2.");
  }

  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: creds.appKey,
    client_secret: creds.appSecret,
    redirect_uri: creds.redirectUri,
  });

  const resp = await fetch(`${DHGATE_OAUTH_TOKEN_URL}?${params.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });

  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Resposta inesperada da DHgate OAuth (HTTP ${resp.status}): ${text.slice(0, 140)}`);
  }

  if (!resp.ok && !json.access_token) {
    throw new Error(
      String(json.error_description || json.error || `DHgate OAuth retornou HTTP ${resp.status}`)
    );
  }

  return parseTokenResponse(json);
}

/**
 * Step 3 (seção 2.3 do PDF): Renova o Access Token usando o Refresh Token (válido por 30 dias).
 */
export async function refreshDhgateAccessToken(
  refreshToken: string
): Promise<DhgateOAuthTokens> {
  const creds = getDhgateCredentials();
  if (!creds) {
    throw new Error("Credenciais DHgate (DHGATE_APP_KEY / DHGATE_APP_SECRET) não configuradas.");
  }
  if (!refreshToken.trim()) {
    throw new Error("Refresh Token da DHgate ausente. Refaça o Passo 2 para autorizar novamente.");
  }

  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken.trim(),
    client_id: creds.appKey,
    client_secret: creds.appSecret,
    scope: "basic",
  });

  const resp = await fetch(`${DHGATE_OAUTH_TOKEN_URL}?${params.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });

  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Resposta inesperada ao renovar token DHgate (HTTP ${resp.status})`);
  }

  if (!resp.ok && !json.access_token) {
    throw new Error(
      String(json.error_description || json.error || `Erro ao renovar token DHgate (HTTP ${resp.status})`)
    );
  }

  return parseTokenResponse(json, refreshToken.trim());
}

function formatDhgateDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

async function callDhgateRouter(
  method: string,
  accessToken: string,
  extraParams: Record<string, string>
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({
    method,
    v: "1.0",
    access_token: accessToken,
    timestamp: String(Date.now()),
    ...extraParams,
  });

  let lastError = "Falha ao conectar ao router da DHgate.";
  for (const baseUrl of DHGATE_API_ROUTERS) {
    try {
      const resp = await fetch(`${baseUrl}?${params.toString()}`, {
        method: "POST",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
      const text = await resp.text();
      let json: Record<string, unknown> = {};
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        lastError = `DHgate retornou resposta não-JSON (HTTP ${resp.status})`;
        continue;
      }

      const statusObj = json.status as { code?: string; message?: string; solution?: string } | undefined;
      if (statusObj?.code && statusObj.code !== "00000000") {
        throw new Error(
          `${statusObj.message || "Erro na API DHgate"} (código ${statusObj.code})${
            statusObj.solution ? ` — ${statusObj.solution}` : ""
          }`
        );
      }

      if (json.code && String(json.code) !== "00000000" && json.message) {
        throw new Error(`${String(json.message)} (código ${String(json.code)})`);
      }

      return json;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      // Se já veio erro explícito da API (código DHgate), não tenta segundo endpoint
      if (lastError.includes("(código")) throw new Error(lastError);
    }
  }

  throw new Error(lastError);
}

/**
 * Step 4 (página 9 do PDF): Lista pedidos e comissões do afiliado (dh.buyer.affiliate.list).
 */
export async function fetchDhgateAffiliateOrders(params: {
  accessToken: string;
  days?: number;
  pageNum?: number;
  pageSize?: number;
  orderNumber?: string;
  verifyStatus?: string;
}): Promise<{
  pageTotal: number;
  pageNum: number;
  pageSize: number;
  orders: DhgateAffiliateOrder[];
}> {
  const days = Math.min(Math.max(Number(params.days) || 30, 1), 90);
  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);

  const json = await callDhgateRouter("dh.buyer.affiliate.list", params.accessToken, {
    pageNum: String(params.pageNum || 1),
    pageSize: String(Math.min(Math.max(params.pageSize || 20, 1), 50)),
    startTime: formatDhgateDate(start),
    endTime: formatDhgateDate(end),
    orderNumber: params.orderNumber?.trim() || "",
    verifyStatus: params.verifyStatus?.trim() || "",
  });

  const rawList = Array.isArray(json.orderListVos)
    ? (json.orderListVos as Array<Record<string, unknown>>)
    : [];

  const orders: DhgateAffiliateOrder[] = rawList.map((o) => ({
    orderNumber: String(o.orderNumber || ""),
    orderCreateTime: String(o.orderCreateTime || ""),
    verifyStatus: String(o.verifyStatus || "Processing"),
    commissionTotalEst: Number(o.commissionTotalEst || 0),
    commissionTotalCon:
      o.commissionTotalCon !== null && o.commissionTotalCon !== undefined
        ? Number(o.commissionTotalCon)
        : null,
    productSubTotal: Number(o.productSubTotal || 0),
    failedReason: o.failedReason ? String(o.failedReason) : null,
  }));

  return {
    pageTotal: Number(json.pageTotal || 0),
    pageNum: Number(json.pageNum || 1),
    pageSize: Number(json.pageSize || 20),
    orders,
  };
}

/**
 * Step 4 (página 10 do PDF): Detalhes de um pedido de afiliado (dh.buyer.affiliate.get).
 */
export async function fetchDhgateAffiliateOrderDetail(params: {
  accessToken: string;
  orderNumber: string;
}): Promise<DhgateAffiliateOrder | null> {
  const json = await callDhgateRouter("dh.buyer.affiliate.get", params.accessToken, {
    orderNumber: params.orderNumber.trim(),
  });

  const vo = json.orderDetailsVo as Record<string, unknown> | undefined;
  if (!vo) return null;

  const rawSkus = Array.isArray(vo.orderSkuVos)
    ? (vo.orderSkuVos as Array<Record<string, unknown>>)
    : [];

  return {
    orderNumber: String(vo.orderNumber || params.orderNumber),
    orderCreateTime: String(vo.orderCreateTime || ""),
    verifyStatus: String(vo.verifyStatus || "Processing"),
    commissionTotalEst: Number(vo.commissionTotalEst || 0),
    commissionTotalCon:
      vo.commissionTotalCon !== null && vo.commissionTotalCon !== undefined
        ? Number(vo.commissionTotalCon)
        : null,
    productSubTotal: Number(vo.productSubTotal || 0),
    failedReason: vo.failedReason ? String(vo.failedReason) : null,
    items: rawSkus.map((sku) => ({
      skuid: sku.skuid ? String(sku.skuid) : undefined,
      spuid: sku.spuid ? String(sku.spuid) : undefined,
      productTitle: sku.productTitle ? String(sku.productTitle) : undefined,
      netUnitPrice: Number(sku.netUnitPrice || 0),
      quantity: Number(sku.quantity || 1),
      commissionRate: Number(sku.commissionRate || 0),
      commissionSku: Number(sku.commissionSku || 0),
    })),
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseDhgatePrice(raw: string): number {
  const cleaned = raw.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return 0;
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(",", "."));
  }
  return Number(cleaned.replace(/,/g, "")) || 0;
}

function decodeXmlSimple(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tags: string[]): string {
  for (const tag of tags) {
    const rx = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
    const m = block.match(rx);
    if (m?.[1]) {
      const val = decodeXmlSimple(m[1]);
      if (val) return val;
    }
  }
  return "";
}

export interface DhgateImportResult {
  itens: CustomSupplierProduct[];
  totalLidos: number;
  totalBloqueados: number;
  formato: "csv" | "xml";
}

/**
 * Importa produtos a partir do arquivo CSV / TSV / XML exportado em aff.dhgate.com
 * (Products -> Export Products) ou URL de feed DHgate, aplicando automaticamente o Affiliate ID.
 */
export async function importDhgateProductsFeed(opts: {
  rawContent?: string;
  feedUrl?: string;
  keyword?: string;
  maxPriceBrl?: number;
  limit?: number;
  runtime: EffectiveStoreRuntime;
}): Promise<DhgateImportResult> {
  const limit = Math.min(Math.max(Number(opts.limit) || 24, 1), 80);
  const keywordFilters = (opts.keyword || "")
    .split(/[,;]+/)
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);

  let rawText = opts.rawContent?.trim() || "";
  if (!rawText && opts.feedUrl) {
    const resp = await fetch(opts.feedUrl.trim(), {
      headers: {
        "User-Agent": "LNStore-DHgateImporter/1.0",
        Accept: "text/csv, application/xml, text/xml, text/plain, */*",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      throw new Error(`Feed DHgate retornou HTTP ${resp.status}.`);
    }
    rawText = (await resp.text()).slice(0, 4_500_000);
  }

  if (!rawText) {
    throw new Error(
      "Envie o arquivo CSV/XML exportado do painel aff.dhgate.com (Export Products) ou cole a URL do feed."
    );
  }

  const usdRate = opts.runtime.exchangeRate.cotacaoEfetiva;
  const blockedExtras = opts.runtime.settings.blockedKeywords || [];
  const itens: CustomSupplierProduct[] = [];
  const seenIds = new Set<string>();
  let totalLidos = 0;
  let totalBloqueados = 0;

  const pushCandidate = (cand: {
    id: string;
    titulo: string;
    preco: number;
    moeda: "USD" | "BRL";
    url: string;
    imagem: string;
    categoriaRaw: string;
    descricao: string;
  }) => {
    const titulo = cand.titulo.trim().slice(0, 140);
    if (titulo.length < 3 || !cand.url.startsWith("http") || cand.preco <= 0) return;

    if (isBlockedProductContent([titulo, cand.categoriaRaw, cand.descricao, cand.url], blockedExtras)) {
      totalBloqueados++;
      return;
    }

    if (keywordFilters.length > 0) {
      const hay = `${titulo} ${cand.categoriaRaw} ${cand.descricao}`.toLowerCase();
      if (!keywordFilters.some((kw) => hay.includes(kw))) return;
    }

    const estBrl = cand.moeda === "BRL" ? cand.preco : cand.preco * usdRate;
    if (opts.maxPriceBrl && opts.maxPriceBrl > 0 && estBrl > opts.maxPriceBrl) return;

    const cleanId =
      cand.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) ||
      Math.random().toString(36).slice(2, 10);
    const id = `dhg-${cleanId}`.toLowerCase();
    if (seenIds.has(id)) return;
    seenIds.add(id);

    itens.push({
      id,
      fonte: "dhgate",
      fornecedorLabel: "DHgate",
      sku: `DHG-${cleanId}`.toUpperCase().slice(0, 36),
      titulo,
      categoria: normalizeToStoreCategory(cand.categoriaRaw, titulo, cand.descricao),
      descricao:
        cand.descricao.slice(0, 350) ||
        "Produto selecionado pela curadoria LNStore com preço promocional verificado e entrega rastreada.",
      imagem: cand.imagem.startsWith("http")
        ? cand.imagem
        : "/images/products/suporte-magnetico.jpg",
      fornecedorUrl: buildDhgateAffiliateUrl(cand.url),
      custoMoeda: cand.moeda,
      custoOriginal: Math.round(cand.preco * 100) / 100,
      prazoEntrega: "12 a 28 dias corridos",
      modoAfiliado: true,
      ativo: true,
    });
  };

  const trimmedStart = rawText.trimStart();
  const isXml =
    trimmedStart.startsWith("<?xml") ||
    trimmedStart.startsWith("<products") ||
    trimmedStart.startsWith("<rss") ||
    /<(?:item|product|offer)[\s>]/i.test(rawText.slice(0, 3000));

  if (isXml) {
    const rx = /<(?:product|item|offer)(?:\s[^>]*)?>[\s\S]*?<\/(?:product|item|offer)>/gi;
    let match: RegExpExecArray | null;
    while ((match = rx.exec(rawText)) !== null) {
      totalLidos++;
      const block = match[0];
      const id =
        extractXmlTag(block, ["itemcode", "product_id", "g:id", "id", "sku"]) ||
        String(totalLidos);
      const titulo = extractXmlTag(block, ["product_name", "name", "g:title", "title"]);
      const priceStr = extractXmlTag(block, [
        "sale_price",
        "min_price",
        "price",
        "g:sale_price",
        "g:price",
      ]);
      const currencyRaw = extractXmlTag(block, ["currency", "currencyId"]) || priceStr;
      const moeda: "USD" | "BRL" = /BRL|R\$/i.test(currencyRaw) ? "BRL" : "USD";
      const url = extractXmlTag(block, [
        "promotion_link",
        "affiliate_url",
        "product_url",
        "url",
        "g:link",
        "link",
      ]);
      const imagem = extractXmlTag(block, [
        "image_url",
        "img_url",
        "image_link",
        "g:image_link",
        "picture",
        "image",
      ]);
      const categoriaRaw = extractXmlTag(block, ["category_name", "category", "g:product_type"]);
      const descricao = extractXmlTag(block, ["description", "g:description"]);

      pushCandidate({
        id,
        titulo,
        preco: parseDhgatePrice(priceStr),
        moeda,
        url,
        imagem,
        categoriaRaw,
        descricao,
      });
      if (itens.length >= limit) break;
    }

    return { itens, totalLidos, totalBloqueados, formato: "xml" };
  }

  // CSV / TSV (Export Products do aff.dhgate.com)
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("Arquivo CSV vazio ou sem produtos.");
  }

  const headerLine = lines[0];
  const delimiter = headerLine.includes("\t")
    ? "\t"
    : (headerLine.match(/;/g)?.length || 0) > (headerLine.match(/,/g)?.length || 0)
      ? ";"
      : ",";

  const headers = splitDelimitedLine(headerLine, delimiter).map((h) =>
    h.replace(/^\uFEFF/, "").toLowerCase().trim()
  );

  const findCol = (names: string[]) =>
    headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));

  const idxId = findCol(["itemcode", "item_code", "product_id", "product id", "sku", "id"]);
  const idxTitle = findCol(["product name", "product_name", "item_name", "title", "name"]);
  const idxPrice = findCol(["sale price", "sale_price", "min price", "min_price", "price", "usd"]);
  const idxCurrency = findCol(["currency"]);
  const idxUrl = findCol([
    "promotion link",
    "promotion_link",
    "affiliate link",
    "affiliate_url",
    "product url",
    "product_url",
    "url",
    "link",
  ]);
  const idxImg = findCol([
    "image url",
    "image_url",
    "img url",
    "img_url",
    "image_link",
    "picture",
    "image",
    "photo",
  ]);
  const idxCat = findCol(["category name", "category_name", "category"]);
  const idxDesc = findCol(["description", "desc"]);

  if (idxTitle === -1 || idxUrl === -1 || idxPrice === -1) {
    throw new Error(
      "Cabeçalho CSV da DHgate não reconhecido. O arquivo precisa ter colunas de nome (Product Name/Title), preço (Price) e link (URL/Promotion Link)."
    );
  }

  for (let i = 1; i < lines.length; i++) {
    totalLidos++;
    const cols = splitDelimitedLine(lines[i], delimiter);
    const id = idxId >= 0 ? cols[idxId] || String(i) : String(i);
    const titulo = cols[idxTitle] || "";
    const priceStr = cols[idxPrice] || "";
    const currencyRaw = (idxCurrency >= 0 ? cols[idxCurrency] : "") || priceStr;
    const moeda: "USD" | "BRL" = /BRL|R\$/i.test(currencyRaw) ? "BRL" : "USD";
    const url = cols[idxUrl] || "";
    const imagem = idxImg >= 0 ? cols[idxImg] || "" : "";
    const categoriaRaw = idxCat >= 0 ? cols[idxCat] || "" : "";
    const descricao = idxDesc >= 0 ? cols[idxDesc] || "" : "";

    pushCandidate({
      id,
      titulo,
      preco: parseDhgatePrice(priceStr),
      moeda,
      url,
      imagem,
      categoriaRaw,
      descricao,
    });
    if (itens.length >= limit) break;
  }

  return { itens, totalLidos, totalBloqueados, formato: "csv" };
}
