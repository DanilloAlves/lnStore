import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { createCJSourcingRequest } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { isBlockedProductContent } from "@/lib/content-filter";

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
          "Configure CJ_API_KEY na Vercel para enviar solicitações de sourcing 1688/Banggood direto para a CJ Dropshipping.",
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

    if (!sourceUrl.startsWith("http")) {
      return NextResponse.json(
        { error: "Informe o link completo (https://...) do produto na 1688.com ou Banggood." },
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

    const result = await createCJSourcingRequest({
      sourceUrl,
      productName,
      productImage: body.productImage,
      priceUsd: body.priceUsd ? Number(body.priceUsd) : undefined,
      remark: body.remark,
    });

    return NextResponse.json({
      ok: true,
      sourcing: result,
      mensagem: `Solicitação de Sourcing enviada para a CJ Dropshipping (ID: ${result.sourcingId}). Em 24-48h a CJ libera o PID no seu painel My CJ → Sourcing.`,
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
