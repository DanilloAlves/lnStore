import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { searchCJProducts } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const serverCfg = getServerConfig();
  if (!serverCfg.cjConfigured) {
    return NextResponse.json(
      {
        error:
          "CJ_API_KEY ainda não está configurada nas variáveis de ambiente do servidor.",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { error: "Digite um termo de busca (preferencialmente em inglês, ex.: car phone holder)." },
      { status: 400 }
    );
  }

  try {
    const runtime = await getEffectiveStoreRuntime();
    const produtos = await searchCJProducts({
      keyword: q,
      page: 1,
      size: 12,
      ignoreCurated: true,
      runtime,
    });

    return NextResponse.json({
      total: produtos.length,
      exchangeRate: runtime.exchangeRate,
      produtos,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao pesquisar produtos na CJ Dropshipping.",
      },
      { status: 502 }
    );
  }
}
