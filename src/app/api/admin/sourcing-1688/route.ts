import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { createCJSourcingRequest } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { isBlockedProductContent } from "@/lib/content-filter";

async function tryExtractOgImage(pageUrl: string): Promise<string | null> {
  try {
    const resp = await fetch(pageUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!resp.ok) return null;
    const html = await resp.text();
    const match =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (!match?.[1]) return null;
    const raw = match[1].trim();
    if (raw.startsWith("//")) return `https:${raw}`;
    if (raw.startsWith("http")) return raw;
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

    // A API da CJ exige productImage obrigatório: tenta extrair automaticamente se não foi informado
    if (!productImage.startsWith("http")) {
      const extracted = await tryExtractOgImage(sourceUrl);
      if (extracted) {
        productImage = extracted;
      }
    }

    if (!productImage.startsWith("http")) {
      return NextResponse.json(
        {
          error:
            "A CJ Dropshipping exige o link da imagem do produto (productImage). Clique com o botão direito na foto do produto → 'Copiar endereço da imagem' e cole no campo de imagem.",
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
