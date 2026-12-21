import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { createCJSourcingRequest } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { isBlockedProductContent } from "@/lib/content-filter";

function normalizeImageUrl(raw: string): string | null {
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

async function tryExtractProductImage(pageUrl: string): Promise<string | null> {
  try {
    const resp = await fetch(pageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(4500),
    });
    if (!resp.ok) return null;
    const html = await resp.text();

    const patterns = [
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i,
      /"image"\s*:\s*"((?:https?:)?\\?\/\\?\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i,
      /((?:https?:)?\/\/(?:s|sc\d+|cbu\d+)\.alicdn\.com\/kf\/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp))/i,
      /((?:https?:)?\/\/imgaz\d*\.staticbg\.com\/[^\s"'<>]+\.(?:jpg|jpeg|png|webp))/i,
    ];

    for (const rx of patterns) {
      const match = html.match(rx);
      if (match?.[1]) {
        const normalized = normalizeImageUrl(match[1]);
        if (normalized && normalized.length <= 200) {
          return normalized;
        }
        if (normalized) {
          // Remove query string para caber no limite de 200 caracteres da CJ
          const withoutQuery = normalized.split("?")[0];
          if (withoutQuery.length <= 200) return withoutQuery;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const cfg = getServerConfig();
  if (!cfg.cjConfigured) {
    return NextResponse.json(
      {
        error:
          "Configure CJ_API_KEY na Vercel para enviar solicitações de sourcing para a CJ Dropshipping.",
      },
      { status: 400 }
    );
  }

  try {
    const body = (await req.json()) as {
      sourceUrl?: string;
      productName?: string;
      productImage?: string;
      priceUsd?: number;
      remark?: string;
    };

    const sourceUrl = String(body.sourceUrl || "").trim();
    const productName = String(body.productName || "").trim();
    let productImage = String(body.productImage || "").trim();

    if (!sourceUrl.startsWith("http")) {
      return NextResponse.json(
        { error: "Informe o link completo (https://...) do produto no Alibaba, 1688 ou Banggood." },
        { status: 400 }
      );
    }
    if (productName.length < 3) {
      return NextResponse.json(
        { error: "Informe um nome para identificar o produto no sourcing." },
        { status: 400 }
      );
    }
    if (isBlockedProductContent([productName, sourceUrl])) {
      return NextResponse.json(
        { error: "Este produto foi bloqueado pelo filtro anti-conteúdo adulto da loja." },
        { status: 400 }
      );
    }

    // A API da CJ exige productImage obrigatório: tenta extrair automaticamente do link
    if (!productImage.startsWith("http")) {
      const extracted = await tryExtractProductImage(sourceUrl);
      if (extracted) {
        productImage = extracted;
      }
    }

    if (!productImage.startsWith("http")) {
      return NextResponse.json(
        {
          error:
            "Não foi possível puxar a foto automaticamente deste link (o Alibaba bloqueia leitura direta em alguns anúncios). Dica: no Alibaba, clique com o botão direito em uma das MINIATURAS PEQUENAS ao lado/abaixo da foto grande → 'Copiar endereço da imagem' e cole no campo de foto (ou abra o produto na CJ em My CJ → Sourcing).",
        },
        { status: 400 }
      );
    }

    const result = await createCJSourcingRequest({
      sourceUrl,
      productName,
      productImage,
      priceUsd: body.priceUsd ? Number(body.priceUsd) : undefined,
      remark: body.remark,
    });

    return NextResponse.json({
      ok: true,
      sourcing: result,
      extractedImage: productImage,
      mensagem: `Solicitação de Sourcing enviada para a CJ Dropshipping (ID: ${result.sourcingId}). Em 24–48h a CJ libera o PID no seu painel My CJ → Sourcing.`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao enviar solicitação de sourcing para a CJ.",
      },
      { status: 502 }
    );
  }
}
