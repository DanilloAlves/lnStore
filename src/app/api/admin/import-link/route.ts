import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  getAliExpressProductById,
  isAliExpressConfigured,
} from "@/lib/aliexpress-client";
import { isBlockedProductContent } from "@/lib/content-filter";
import {
  getShopeeProductById,
  isShopeeConfigured,
  resolveShopeeItemIdFromUrl,
} from "@/lib/shopee-client";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

type DetectedSupplier = "shopee" | "aliexpress" | "banggood" | "1688";

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeUrl(raw: string): string | null {
  const cleaned = raw
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .trim();
  if (!cleaned) return null;
  if (cleaned.startsWith("//")) return `https:${cleaned}`;
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    return cleaned;
  }
  return null;
}

function detectSupplierFromUrl(urlStr: string): DetectedSupplier {
  const lower = urlStr.toLowerCase();
  if (lower.includes("shopee.") || lower.includes("shope.ee")) return "shopee";
  if (lower.includes("aliexpress.") || lower.includes("s.click.aliexpress")) {
    return "aliexpress";
  }
  if (lower.includes("banggood.")) return "banggood";
  return "1688";
}

function guessCategoryFromTitle(title: string): string {
  const t = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/(cilios|sobrancelha|lash|eyelash|eyebrow|pinca|henna|curvex|espelho led|maquiagem)/.test(t)) {
    return "Cílios & Sobrancelhas";
  }
  if (/(unha|manicure|pedicure|esmalte|nail|cabine uv|cabine led|polygel|lixa eletrica)/.test(t)) {
    return "Unhas & Manicure";
  }
  if (/(vestido|macacao|macaquinho|blusa|calca|saia|bolsa|sapato|sandalia|tenis|brinco|colar|pulseira|biquini|conjunto feminino|cropped|jaqueta|casaco|plus size|frente unica|madrinha)/.test(t)) {
    return "Moda & Acessórios";
  }
  if (/(skincare|pele|facial|serum|limpeza de pele|dermaplaning|hidratante|protetor solar|mascara facial|beauty|cosmetic)/.test(t)) {
    return "Beleza & Skincare";
  }
  if (/(\bspa\b|ventosa|massagem|massageador|aromaterapia|difusor|oleo essencial|relaxante|escalda pes)/.test(t)) {
    return "Bem-Estar & Spa";
  }
  if (/(creatina|whey|proteina|suplemento|garrafa termica|academia|treino|elastico|fitness|esporte)/.test(t)) {
    return "Esporte & Bem-Estar";
  }
  if (/(carro|veicular|automotivo|pneu|painel|volante|\bcar\b|vehicle)/.test(t)) {
    return "Automotivo";
  }
  if (/(lavadora|compressor|inflador|parafusadeira|furadeira|ferramenta|garagem|chave)/.test(t)) {
    return "Ferramentas & Garagem";
  }
  if (/(luminaria|\bled\b|lampada|sensor|abajur|\bluz\b)/.test(t)) {
    return "Iluminação & Smart Home";
  }
  if (/(notebook|laptop|usb|hub|teclado|mouse|escritorio|mesa|cabo|suporte celular)/.test(t)) {
    return "Tech & Escritório";
  }
  if (/(processador|alho|azeite|borrifador|seladora|cozinha|panela|faca|liquidificador)/.test(t)) {
    return "Cozinha Prática";
  }
  if (/(\bpet\b|\bpets\b|cachorro|gato|racao|tira pelos|coleira|\bdog\b|\bcat\b)/.test(t)) {
    return "Pet Shop";
  }
  return "Casa & Organização";
}

function extractTitleFromSlug(finalUrl: string): string | null {
  try {
    const parsed = new URL(finalUrl);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return null;

    // Shopee: /Nome-Do-Produto-i.12345.67890
    const shopeeSeg = segments.find((s) => /-i\.\d+\.\d+$/i.test(s));
    if (shopeeSeg) {
      const slug = shopeeSeg.replace(/-i\.\d+\.\d+$/i, "");
      const decoded = decodeURIComponent(slug).replace(/-/g, " ").trim();
      if (decoded.length >= 4) return decoded;
    }

    // Alibaba / Banggood / geral: pega o maior segmento textual legível
    const best = segments
      .map((s) =>
        decodeURIComponent(s)
          .replace(/\.html?$/i, "")
          .replace(/_\d+$/, "")
          .replace(/[-_]+/g, " ")
          .trim()
      )
      .filter((s) => s.length >= 8 && /[a-zA-Z]{3,}/.test(s) && !/^product detail$/i.test(s))
      .sort((a, b) => b.length - a.length)[0];

    return best ? best.slice(0, 140) : null;
  } catch {
    return null;
  }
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
  return match?.[1] ? decodeHtmlEntities(match[1]) : null;
}

function parseJsonLd(html: string): {
  name?: string;
  description?: string;
  image?: string;
  price?: number;
  currency?: string;
} {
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
        const rawImage = Array.isArray(obj.image) ? obj.image[0] : obj.image;
        const imageStr =
          typeof rawImage === "string"
            ? rawImage
            : rawImage && typeof rawImage === "object"
              ? String((rawImage as Record<string, unknown>).url || "")
              : undefined;

        const rawPrice =
          offers?.price ?? offers?.lowPrice ?? offers?.highPrice ?? obj.price;
        const numPrice = Number(String(rawPrice || "").replace(",", "."));

        return {
          name: obj.name ? decodeHtmlEntities(String(obj.name)) : undefined,
          description: obj.description
            ? decodeHtmlEntities(String(obj.description))
            : undefined,
          image: imageStr ? normalizeUrl(imageStr) || undefined : undefined,
          price: Number.isFinite(numPrice) && numPrice > 0 ? numPrice : undefined,
          currency: offers?.priceCurrency
            ? String(offers.priceCurrency).toUpperCase()
            : undefined,
        };
      }
    } catch {
      // ignora bloco JSON-LD inválido
    }
  }
  return {};
}

function cleanProductTitle(raw: string): string {
  return raw
    .replace(/\s*\|\s*Shopee Brasil.*$/i, "")
    .replace(/\s*-\s*Shopee Brasil.*$/i, "")
    .replace(/\s*\|\s*AliExpress.*$/i, "")
    .replace(/\s*-\s*AliExpress.*$/i, "")
    .replace(/\s*\|\s*Alibaba\.com.*$/i, "")
    .replace(/\s*-\s*Banggood.*$/i, "")
    .replace(/^Compre\s+/i, "")
    .trim()
    .slice(0, 140);
}

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { url?: string };
    const rawInput = String(body.url || "").trim();

    // Aceita tanto URL pura quanto texto colado do botão "Compartilhar" da Shopee/app
    const extractedUrlMatch = rawInput.match(/https?:\/\/[^\s"'<>]+/i);
    const inputUrl = extractedUrlMatch ? extractedUrlMatch[0].replace(/[),.;!?]+$/, "") : rawInput;

    if (!inputUrl.startsWith("http://") && !inputUrl.startsWith("https://")) {
      return NextResponse.json(
        { error: "Cole um link completo começando com https://..." },
        { status: 400 }
      );
    }

    // Se o usuário colou o texto de compartilhamento com preço (ex.: "por R$ 39,90 https://s.shopee...")
    let pastedTextPrice: number | null = null;
    const pastedPriceMatch = rawInput.match(/R\$\s?(\d{1,4}(?:\.\d{3})*[.,]\d{2})/i);
    if (pastedPriceMatch?.[1]) {
      const parsed = Number(pastedPriceMatch[1].replace(/\./g, "").replace(",", "."));
      if (Number.isFinite(parsed) && parsed > 0) pastedTextPrice = parsed;
    }

    let finalUrl = inputUrl;
    let html = "";
    let fetchBlocked = false;

    // Caminho ultra-rápido da Shopee Open API: resolve links curtos (s.shopee.com.br / shope.ee)
    // lendo o header Location antes de qualquer tela de login, e puxa 100% dos dados via GraphQL oficial!
    if (detectSupplierFromUrl(inputUrl) === "shopee" && isShopeeConfigured()) {
      try {
        const resolved = await resolveShopeeItemIdFromUrl(inputUrl);
        if (resolved.resolvedUrl) finalUrl = resolved.resolvedUrl;
        if (resolved.itemId) {
          const runtime = await getEffectiveStoreRuntime();
          const prod = await getShopeeProductById(resolved.itemId, runtime);
          if (prod) {
            return NextResponse.json({
              ok: true,
              dados: {
                fornecedor: "shopee",
                moeda: "BRL",
                titulo: prod.titulo,
                categoria: guessCategoryFromTitle(prod.titulo),
                preco: prod.custoOriginal ?? prod.precoBrl,
                imagem: prod.imagemPrincipal,
                descricao: prod.descricaoCurta,
                linkOriginal: prod.linkAfiliado || inputUrl,
                linkResolvido: finalUrl,
                modoAfiliadoSugerido: true,
                comissaoEstimadaPercent: prod.comissaoEstimadaPercent,
              },
              aviso:
                "Dados 100% preenchidos automaticamente via Open API oficial da Shopee Brasil (com link de afiliado oficial)!",
            });
          }
        }
      } catch {
        // segue para estratégia padrão
      }
    }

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
          const candidateHtml = await resp.text();
          const hasUsefulMeta =
            /property=["']og:image["']/i.test(candidateHtml) ||
            /application\/ld\+json/i.test(candidateHtml) ||
            /down-br\.img\.susercontent\.com/i.test(candidateHtml);
          if (candidateHtml.length > html.length || hasUsefulMeta) {
            html = candidateHtml;
          }
          if (hasUsefulMeta) {
            fetchBlocked = false;
            break;
          }
        } else {
          fetchBlocked = true;
        }
      } catch {
        fetchBlocked = true;
      }
    }

    const fornecedor = detectSupplierFromUrl(finalUrl || inputUrl);

    // 0. Caminho oficial sem bloqueio: se a Open API da Shopee ou AliExpress já estiver ativa,
    // extrai o ID do produto direto da URL e busca título, foto e preço exato pela API oficial!
    if (fornecedor === "shopee" && isShopeeConfigured()) {
      const shpMatch =
        finalUrl.match(/-i\.\d+\.(\d+)/i) ||
        finalUrl.match(/\/product\/\d+\/(\d+)/i) ||
        inputUrl.match(/-i\.\d+\.(\d+)/i);
      if (shpMatch?.[1]) {
        try {
          const runtime = await getEffectiveStoreRuntime();
          const prod = await getShopeeProductById(shpMatch[1], runtime);
          if (prod) {
            return NextResponse.json({
              ok: true,
              dados: {
                fornecedor: "shopee",
                moeda: "BRL",
                titulo: prod.titulo,
                categoria: guessCategoryFromTitle(prod.titulo),
                preco: prod.custoOriginal ?? prod.precoBrl,
                imagem: prod.imagemPrincipal,
                descricao: prod.descricaoCurta,
                linkOriginal: prod.linkAfiliado || inputUrl,
                linkResolvido: finalUrl,
                modoAfiliadoSugerido: true,
              },
              aviso:
                "Dados 100% preenchidos automaticamente via Open API oficial da Shopee Brasil!",
            });
          }
        } catch {
          // cai para extração HTML padrão
        }
      }
    }

    if (fornecedor === "aliexpress" && isAliExpressConfigured()) {
      const aliMatch =
        finalUrl.match(/\/item\/(\d+)\.html/i) ||
        inputUrl.match(/\/item\/(\d+)\.html/i);
      if (aliMatch?.[1]) {
        try {
          const runtime = await getEffectiveStoreRuntime();
          const prod = await getAliExpressProductById(aliMatch[1], runtime);
          if (prod) {
            return NextResponse.json({
              ok: true,
              dados: {
                fornecedor: "aliexpress",
                moeda: "BRL",
                titulo: prod.titulo,
                categoria: guessCategoryFromTitle(prod.titulo),
                preco: prod.custoOriginal ?? prod.precoBrl,
                imagem: prod.imagemPrincipal,
                descricao: prod.descricaoCurta,
                linkOriginal: prod.linkAfiliado || inputUrl,
                linkResolvido: finalUrl,
                modoAfiliadoSugerido: true,
              },
              aviso:
                "Dados 100% preenchidos automaticamente via Open API oficial do AliExpress!",
            });
          }
        } catch {
          // cai para extração HTML padrão
        }
      }
    }

    const ld = html ? parseJsonLd(html) : {};

    // 1. Título
    const ogTitle =
      (html && extractMetaTag(html, "property", "og:title")) ||
      (html && extractMetaTag(html, "name", "twitter:title"));
    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const htmlTitle = titleTagMatch?.[1] ? decodeHtmlEntities(titleTagMatch[1]) : "";

    const rawTitleCandidates = [
      ld.name,
      ogTitle,
      htmlTitle,
      extractTitleFromSlug(finalUrl),
      extractTitleFromSlug(inputUrl),
    ].filter((t): t is string => {
      if (!t) return false;
      const lower = t.toLowerCase();
      // Ignora títulos genéricos de páginas de login/anti-bot
      if (
        lower === "shopee brasil" ||
        lower.includes("faça login") ||
        lower.includes("captcha") ||
        lower.includes("just a moment") ||
        lower.includes("access denied") ||
        lower.includes("robot check")
      ) {
        return false;
      }
      return t.trim().length >= 4;
    });

    const titulo = rawTitleCandidates[0] ? cleanProductTitle(rawTitleCandidates[0]) : "";

    // 2. Bloqueio de conteúdo adulto
    if (isBlockedProductContent([titulo, inputUrl, finalUrl])) {
      return NextResponse.json(
        { error: "Este produto foi bloqueado pelo filtro anti-conteúdo adulto da loja." },
        { status: 400 }
      );
    }

    // 3. Imagem
    const ogImg =
      (html && extractMetaTag(html, "property", "og:image:secure_url")) ||
      (html && extractMetaTag(html, "property", "og:image")) ||
      (html && extractMetaTag(html, "name", "twitter:image"));

    let imagem = ld.image || (ogImg ? normalizeUrl(ogImg) : null) || "";
    if (!imagem && html) {
      const imgPatterns = [
        /((?:https?:)?\/\/down-br\.img\.susercontent\.com\/file\/[A-Za-z0-9._-]+)/i,
        /((?:https?:)?\/\/cf\.shopee\.com\.br\/file\/[A-Za-z0-9._-]+)/i,
        /((?:https?:)?\/\/ae0\d\.alicdn\.com\/kf\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp))/i,
        /((?:https?:)?\/\/(?:s|sc\d+|cbu\d+)\.alicdn\.com\/kf\/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp))/i,
        /((?:https?:)?\/\/imgaz\d*\.staticbg\.com\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp))/i,
      ];
      for (const rx of imgPatterns) {
        const m = html.match(rx);
        if (m?.[1]) {
          imagem = normalizeUrl(m[1]) || "";
          if (imagem) break;
        }
      }
    }

    // 4. Preço e Moeda
    let preco: number | null = ld.price ?? pastedTextPrice ?? null;
    if (!preco && html) {
      const metaPrice =
        extractMetaTag(html, "property", "product:price:amount") ||
        extractMetaTag(html, "property", "og:price:amount") ||
        extractMetaTag(html, "name", "twitter:data1");
      if (metaPrice) {
        const cleanedMeta = metaPrice.replace(/[^\d.,]/g, "");
        const normalizedMeta = cleanedMeta.includes(",")
          ? cleanedMeta.replace(/\./g, "").replace(",", ".")
          : cleanedMeta;
        const n = Number(normalizedMeta);
        if (Number.isFinite(n) && n > 0) preco = n;
      }
    }
    if (!preco && html) {
      const metaDescForPrice =
        extractMetaTag(html, "property", "og:description") ||
        extractMetaTag(html, "name", "description") ||
        "";
      const descBrl = metaDescForPrice.match(/R\$\s?(\d{1,4}(?:\.\d{3})*[.,]\d{2})/);
      if (descBrl?.[1]) {
        const n = Number(descBrl[1].replace(/\./g, "").replace(",", "."));
        if (Number.isFinite(n) && n > 0) preco = n;
      }
    }
    if (!preco && html) {
      const brlMatch = html.match(/R\$\s?(\d{1,4}(?:\.\d{3})*,\d{2})/);
      if (brlMatch?.[1]) {
        const n = Number(brlMatch[1].replace(/\./g, "").replace(",", "."));
        if (Number.isFinite(n) && n > 0) preco = n;
      }
    }

    let moeda: "BRL" | "USD" | "CNY" =
      fornecedor === "shopee" || fornecedor === "aliexpress" || fornecedor === "1688"
        ? "BRL"
        : "USD";
    if (ld.currency === "USD") moeda = "USD";
    else if (ld.currency === "CNY") moeda = "CNY";
    else if (ld.currency === "BRL") moeda = "BRL";

    // 5. Descrição
    const rawDesc =
      ld.description ||
      (html && extractMetaTag(html, "property", "og:description")) ||
      (html && extractMetaTag(html, "name", "description")) ||
      "";
    const descricao = rawDesc.slice(0, 260);

    const categoria = titulo ? guessCategoryFromTitle(titulo) : "Beleza & Skincare";
    const faltantes: string[] = [];
    if (!titulo) faltantes.push("título");
    if (!preco) faltantes.push("preço");
    if (!imagem) faltantes.push("foto");

    const aviso =
      faltantes.length > 0
        ? `A Shopee/loja limitou a leitura direta pelo servidor (faltou: ${faltantes.join(", ")}). Dica: use o botão "Enviar p/ LNStore" na barra de favoritos do seu navegador para puxar 100% automático em 1 clique!`
        : "Dados preenchidos automaticamente! Confira os campos e clique em + Adicionar.";

    return NextResponse.json({
      ok: true,
      dados: {
        fornecedor,
        moeda,
        titulo,
        categoria,
        preco,
        imagem,
        descricao,
        linkOriginal: inputUrl,
        linkResolvido: finalUrl,
        modoAfiliadoSugerido: fornecedor === "shopee" || fornecedor === "aliexpress",
      },
      aviso,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Erro ao extrair dados do link.",
      },
      { status: 500 }
    );
  }
}
