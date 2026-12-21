import { NextRequest, NextResponse } from "next/server";
import { is1688Configured, search1688Products } from "@/lib/1688-client";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  if (!is1688Configured()) {
    return NextResponse.json(
      {
        error:
          "API 1688 ainda não está configurada. Cadastre API_1688_TOKEN (token TMAPI de tmapi.top) na Vercel, ou use o Sourcing 1688 via CJ / cadastro manual abaixo.",
      },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) {
    return NextResponse.json(
      { error: "Digite um termo para pesquisar na 1688.com (ex.: car phone holder)." },
      { status: 400 }
    );
  }

  try {
    const runtime = await getEffectiveStoreRuntime();
    const produtos = await search1688Products({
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
            : "Erro ao consultar a API 1688.com.",
      },
      { status: 502 }
    );
  }
}
