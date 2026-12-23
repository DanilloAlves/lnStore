import { isBlockedProductContent } from "./content-filter";
import type { CustomSupplierProduct, EffectiveStoreRuntime } from "./store-settings";

export interface AdmitadFeedImportOptions {
  feedUrl?: string;
  rawContent?: string;
  lojaNome: string;
  categoriaPadrao?: string;
  keyword?: string;
  maxPriceBrl?: number;
  limit?: number;
  runtime: EffectiveStoreRuntime;
}

export interface AdmitadFeedImportResult {
  itens: CustomSupplierProduct[];
  totalLidos: number;
  totalBloqueados: number;
  formato: "xml" | "csv";
}

function decodeXml(str: string): string {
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

function extractTag(block: string, tags: string[]): string {
  for (const tag of tags) {
    const rx = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
    const m = block.match(rx);
    if (m?.[1]) {
      const val = decodeXml(m[1]);
      if (val) return val;
    }
  }
  return "";
}

function parsePriceNumber(raw: string): number {
  const cleaned = raw.replace(/[^\d.,]/g, "").trim();
  if (!cleaned) return 0;
  // Se tiver vírgula como decimal brasileiro (ex.: 129,90)
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(",", "."));
  }
  return Number(cleaned.replace(/,/g, "")) || 0;
}

function normalizeCurrency(raw: string): "BRL" | "USD" | "CNY" {
  const upper = raw.toUpperCase();
  if (upper.includes("BRL") || upper.includes("R$")) return "BRL";
  if (upper.includes("CNY") || upper.includes("RMB") || upper.includes("¥")) return "CNY";
  return "USD";
}

function guessCategory(title: string, rawCategory: string, fallback: string): string {
  const combined = `${title} ${rawCategory}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/(cilios|sobrancelha|lash|eyelash|eyebrow|pinca|henna|curvex|espelho led|maquiagem)/.test(combined)) {
    return "Cílios & Sobrancelhas";
  }
  if (/(unha|manicure|pedicure|esmalte|nail|cabine uv|cabine led|polygel|lixa eletrica)/.test(combined)) {
    return "Unhas & Manicure";
  }
  if (/(skincare|pele|facial|serum|limpeza de pele|dermaplaning|hidratante|protetor solar|mascara facial|beauty|cosmetic)/.test(combined)) {
    return "Beleza & Skincare";
  }
  if (/(spa|ventosa|massagem|massageador|aromaterapia|difusor|oleo essencial|relaxante|escalda pes)/.test(combined)) {
    return "Bem-Estar & Spa";
  }
  if (/(carro|veicular|automotivo|pneu|car |vehicle|auto )/.test(combined)) {
    return "Automotivo";
  }
  if (/(lavadora|compressor|inflador|parafusadeira|furadeira|ferramenta|tool|drill)/.test(combined)) {
    return "Ferramentas & Garagem";
  }
  if (/(luminaria|led|lamp|sensor|light|luz)/.test(combined)) {
    return "Iluminação & Smart Home";
  }
  if (/(notebook|laptop|usb|hub|teclado|mouse|escritorio|keyboard|phone|charger|earbud)/.test(combined)) {
    return "Tech & Escritório";
  }
  if (/(processador|alho|azeite|cozinha|kitchen|cook|blender|coffee)/.test(combined)) {
    return "Cozinha Prática";
  }
  if (/(pet|cachorro|gato|dog|cat|grooming)/.test(combined)) {
    return "Pet Shop";
  }
  if (/(garrafa|academia|treino|fitness|sport|camping|gym)/.test(combined)) {
    return "Esporte & Bem-Estar";
  }
  if (/(organizador|storage|organizer|home|casa|garden|decor)/.test(combined)) {
    return "Casa & Organização";
  }
  return fallback || "Beleza & Skincare";
}

function estimateBrl(
  amount: number,
  currency: "BRL" | "USD" | "CNY",
  runtime: EffectiveStoreRuntime
): number {
  if (currency === "BRL") return amount;
  if (currency === "CNY") return amount * runtime.exchangeRate.cotacaoCnyEfetiva;
  return amount * runtime.exchangeRate.cotacaoEfetiva;
}

function splitCsvLine(line: string, delimiter: string): string[] {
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

/**
 * Baixa até maxBytes de um feed URL em streaming para suportar feeds grandes da Admitad
 * sem estourar memória nem timeout na Vercel.
 */
async function readFeedChunkFromUrl(feedUrl: string, maxBytes = 4_500_000): Promise<string> {
  const resp = await fetch(feedUrl, {
    headers: {
      "User-Agent": "LNStore-FeedImporter/1.0",
      Accept: "application/xml, text/xml, text/csv, text/plain, */*",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(12000),
  });

  if (!resp.ok) {
    throw new Error(`Feed da Admitad retornou HTTP ${resp.status}. Verifique se a URL está correta e ativa.`);
  }

  if (!resp.body) {
    return (await resp.text()).slice(0, maxBytes);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let collected = "";
  let bytesRead = 0;

  try {
    while (bytesRead < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      collected += decoder.decode(value, { stream: true });
    }
    collected += decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }

  return collected;
}

function buildFilteredProduct(
  raw: {
    id: string;
    titulo: string;
    preco: number;
    moeda: "BRL" | "USD" | "CNY";
    url: string;
    imagem: string;
    categoriaRaw: string;
    descricao: string;
  },
  opts: AdmitadFeedImportOptions,
  keywordFilters: string[]
): { accepted?: CustomSupplierProduct; blocked?: boolean } {
  const titulo = raw.titulo.trim().slice(0, 140);
  if (titulo.length < 3 || !raw.url.startsWith("http") || raw.preco <= 0) {
    return {};
  }

  if (
    isBlockedProductContent(
      [titulo, raw.categoriaRaw, raw.descricao, raw.url],
      opts.runtime.settings.blockedKeywords || []
    )
  ) {
    return { blocked: true };
  }

  if (keywordFilters.length > 0) {
    const haystack = `${titulo} ${raw.categoriaRaw} ${raw.descricao}`.toLowerCase();
    const matchesAny = keywordFilters.some((kw) => haystack.includes(kw));
    if (!matchesAny) return {};
  }

  const estBrl = estimateBrl(raw.preco, raw.moeda, opts.runtime);
  if (opts.maxPriceBrl && opts.maxPriceBrl > 0 && estBrl > opts.maxPriceBrl) {
    return {};
  }

  const cleanId = raw.id
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32) || Math.random().toString(36).slice(2, 10);

  const lojaClean = opts.lojaNome.trim() || "Admitad";

  return {
    accepted: {
      id: `adm-${cleanId}`.toLowerCase(),
      fonte: "admitad",
      fornecedorLabel: lojaClean,
      sku: `ADM-${cleanId}`.toUpperCase().slice(0, 36),
      titulo,
      categoria: guessCategory(titulo, raw.categoriaRaw, opts.categoriaPadrao || ""),
      descricao:
        raw.descricao.slice(0, 350) ||
        `Oferta selecionada via ${lojaClean} (Admitad) com preço promocional verificado.`,
      imagem: raw.imagem.startsWith("http")
        ? raw.imagem
        : "/images/products/suporte-magnetico.jpg",
      fornecedorUrl: raw.url,
      custoMoeda: raw.moeda,
      custoOriginal: Math.round(raw.preco * 100) / 100,
      prazoEntrega: "10 a 25 dias corridos",
      modoAfiliado: true,
      ativo: true,
    },
  };
}

export async function importAdmitadFeed(
  opts: AdmitadFeedImportOptions
): Promise<AdmitadFeedImportResult> {
  const limit = Math.min(Math.max(Number(opts.limit) || 24, 1), 80);
  const keywordFilters = (opts.keyword || "")
    .split(/[,;]+/)
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);

  let rawText = opts.rawContent?.trim() || "";
  if (!rawText && opts.feedUrl) {
    rawText = await readFeedChunkFromUrl(opts.feedUrl.trim());
  }

  if (!rawText) {
    throw new Error("Informe a URL do Product Feed ou envie um arquivo XML/CSV da Admitad.");
  }

  const trimmedStart = rawText.trimStart();
  const isXml =
    trimmedStart.startsWith("<?xml") ||
    trimmedStart.startsWith("<yml_catalog") ||
    trimmedStart.startsWith("<rss") ||
    trimmedStart.startsWith("<feed") ||
    /<offer[\s>]/i.test(rawText.slice(0, 4000)) ||
    /<item[\s>]/i.test(rawText.slice(0, 4000));

  const itens: CustomSupplierProduct[] = [];
  const seenIds = new Set<string>();
  let totalLidos = 0;
  let totalBloqueados = 0;

  if (isXml) {
    // Mapeia categorias YML (<category id="123">Nome</category>)
    const catMap = new Map<string, string>();
    const catMatches = rawText.matchAll(
      /<category[^>]+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/category>/gi
    );
    for (const cm of catMatches) {
      catMap.set(cm[1].trim(), decodeXml(cm[2]));
    }

    const offerRegex = /<(?:offer|item)(?:\s[^>]*)?>[\s\S]*?<\/(?:offer|item)>/gi;
    let match: RegExpExecArray | null;

    while ((match = offerRegex.exec(rawText)) !== null) {
      totalLidos++;
      const block = match[0];

      const idAttr = block.match(/<(?:offer|item)[^>]+id=["']([^"']+)["']/i)?.[1];
      const id =
        idAttr ||
        extractTag(block, ["g:id", "id", "offer_id", "vendorCode"]) ||
        String(totalLidos);

      const titulo = extractTag(block, ["name", "g:title", "title", "model"]);
      const priceStr = extractTag(block, ["price", "g:sale_price", "g:price", "sale_price"]);
      const currencyRaw =
        extractTag(block, ["currencyId", "currency"]) ||
        (priceStr.match(/[A-Z]{3}/)?.[0] ?? "USD");
      const url = extractTag(block, ["url", "g:link", "link"]);
      const imagem = extractTag(block, [
        "picture",
        "g:image_link",
        "image_link",
        "image_url",
        "image",
      ]);
      const catId = extractTag(block, ["categoryId"]);
      const categoriaRaw =
        (catId && catMap.get(catId)) ||
        extractTag(block, ["category", "category_name", "g:product_type", "typePrefix"]);
      const descricao = extractTag(block, ["description", "g:description"]);

      const res = buildFilteredProduct(
        {
          id,
          titulo,
          preco: parsePriceNumber(priceStr),
          moeda: normalizeCurrency(currencyRaw),
          url,
          imagem,
          categoriaRaw,
          descricao,
        },
        opts,
        keywordFilters
      );

      if (res.blocked) totalBloqueados++;
      if (res.accepted && !seenIds.has(res.accepted.id)) {
        seenIds.add(res.accepted.id);
        itens.push(res.accepted);
        if (itens.length >= limit) break;
      }
    }

    return { itens, totalLidos, totalBloqueados, formato: "xml" };
  }

  // === PARSER CSV / TSV ===
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("Arquivo CSV vazio ou sem linhas de produtos.");
  }

  const headerLine = lines[0];
  const delimiter =
    (headerLine.match(/;/g)?.length || 0) >= (headerLine.match(/,/g)?.length || 0) &&
    headerLine.includes(";")
      ? ";"
      : headerLine.includes("\t")
        ? "\t"
        : ",";

  const headers = splitCsvLine(headerLine, delimiter).map((h) =>
    h.replace(/^\uFEFF/, "").toLowerCase().trim()
  );

  const findCol = (names: string[]) =>
    headers.findIndex((h) => names.some((n) => h === n || h.includes(n)));

  const idxId = findCol(["offer_id", "id", "sku", "product_id"]);
  const idxTitle = findCol(["name", "title", "product_name"]);
  const idxPrice = findCol(["price", "sale_price"]);
  const idxCurrency = findCol(["currencyid", "currency"]);
  const idxUrl = findCol(["url", "link", "deeplink", "affiliate_url"]);
  const idxImg = findCol(["picture", "image_link", "image_url", "image", "img"]);
  const idxCat = findCol(["category_name", "category", "product_type"]);
  const idxDesc = findCol(["description", "desc"]);

  if (idxTitle === -1 || idxUrl === -1 || idxPrice === -1) {
    throw new Error(
      "Cabeçalho CSV não reconhecido. O arquivo precisa ter colunas de nome (name/title), preço (price) e link (url/link)."
    );
  }

  for (let i = 1; i < lines.length; i++) {
    totalLidos++;
    const cols = splitCsvLine(lines[i], delimiter);
    const id = idxId >= 0 ? cols[idxId] || String(i) : String(i);
    const titulo = cols[idxTitle] || "";
    const priceStr = cols[idxPrice] || "";
    const currencyRaw =
      (idxCurrency >= 0 ? cols[idxCurrency] : "") ||
      (priceStr.match(/[A-Z]{3}/)?.[0] ?? "BRL");
    const url = cols[idxUrl] || "";
    const imagem = idxImg >= 0 ? cols[idxImg] || "" : "";
    const categoriaRaw = idxCat >= 0 ? cols[idxCat] || "" : "";
    const descricao = idxDesc >= 0 ? cols[idxDesc] || "" : "";

    const res = buildFilteredProduct(
      {
        id,
        titulo,
        preco: parsePriceNumber(priceStr),
        moeda: normalizeCurrency(currencyRaw),
        url,
        imagem,
        categoriaRaw,
        descricao,
      },
      opts,
      keywordFilters
    );

    if (res.blocked) totalBloqueados++;
    if (res.accepted && !seenIds.has(res.accepted.id)) {
      seenIds.add(res.accepted.id);
      itens.push(res.accepted);
      if (itens.length >= limit) break;
    }
  }

  return { itens, totalLidos, totalBloqueados, formato: "csv" };
}
