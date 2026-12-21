import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { isBanggoodConfigured, searchBanggoodProducts } from "@/lib/banggood-client";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!isBanggoodConfigured()) {
    return NextResponse.json(
      {
        error:
          "Banggood API não configurada. Cadastre BANGGOOD_APP_ID e BANGGOOD_APP_SECRET (ou BANGGOOD_API_KEY) na Vercel, ou use o cadastro manual de produtos Banggood abaixo.",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { error: "Digite um termo para pesquisar na Banggood." },
      { status: 400 }
    );
  }

  try {
    const runtime = await getEffectiveStoreRuntime();
    const produtos = await searchBanggoodProducts({
      keyword: q,
      page: 1,
      size: 12,
      runtime,
    });
    return NextResponse.json({ total: produtos.length, produtos });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao consultar a API da Banggood.",
      },
      { status: 502 }
    );
  }
}
