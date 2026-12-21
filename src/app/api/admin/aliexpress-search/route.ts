import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  isAliExpressConfigured,
  searchAliExpressProducts,
} from "@/lib/aliexpress-client";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!isAliExpressConfigured()) {
    return NextResponse.json(
      {
        error:
          "AliExpress API não configurada. Cadastre ALIEXPRESS_APP_KEY e ALIEXPRESS_APP_SECRET (grátis em portals.aliexpress.com) na Vercel, ou cadastre ofertas AliExpress manualmente abaixo.",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { error: "Digite um termo para buscar no AliExpress (ex.: mini aspirador portatil)." },
      { status: 400 }
    );
  }

  try {
    const runtime = await getEffectiveStoreRuntime();
    const produtos = await searchAliExpressProducts({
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
            : "Erro ao consultar a API do AliExpress.",
      },
      { status: 502 }
    );
  }
}
