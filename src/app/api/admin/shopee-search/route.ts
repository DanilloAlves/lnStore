import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { isShopeeConfigured, searchShopeeProducts } from "@/lib/shopee-client";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!isShopeeConfigured()) {
    return NextResponse.json(
      {
        error:
          "Shopee Brasil API não configurada. Cadastre SHOPEE_APP_ID e SHOPEE_APP_SECRET (grátis em affiliate.shopee.com.br → Open API) na Vercel, ou cadastre ofertas Shopee manualmente abaixo.",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { error: "Digite um termo em português (ex.: suporte magnetico veicular)." },
      { status: 400 }
    );
  }

  try {
    const runtime = await getEffectiveStoreRuntime();
    const produtos = await searchShopeeProducts({
      keyword: q,
      page: 1,
      size: 12,
      ignoreCurated: true,
      runtime,
    });
    return NextResponse.json({ total: produtos.length, produtos });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao consultar a Shopee Brasil API.",
      },
      { status: 502 }
    );
  }
}
