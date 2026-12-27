import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { importDhgateProductsFeed } from "@/lib/dhgate-client";
import { getEffectiveStoreRuntime, saveManagerSettings } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      feedUrl?: string;
      rawContent?: string;
      keyword?: string;
      maxPriceBrl?: number;
      limit?: number;
      replaceSameSource?: boolean;
    };

    const feedUrl = String(body.feedUrl || "").trim();
    const rawContent = String(body.rawContent || "").trim();

    if (!feedUrl && !rawContent) {
      return NextResponse.json(
        {
          error:
            "Envie o arquivo CSV/XML exportado em aff.dhgate.com (Export Products) ou cole a URL do feed.",
        },
        { status: 400 }
      );
    }

    const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
    const result = await importDhgateProductsFeed({
      feedUrl: feedUrl || undefined,
      rawContent: rawContent || undefined,
      keyword: body.keyword ? String(body.keyword).trim() : undefined,
      maxPriceBrl: Number(body.maxPriceBrl) || undefined,
      limit: Number(body.limit) || 24,
      runtime,
    });

    if (result.itens.length === 0) {
      return NextResponse.json(
        {
          error: `Nenhum produto compatível encontrado (lidos: ${result.totalLidos}, bloqueados: ${result.totalBloqueados}). Tente remover o filtro de palavras ou aumentar o preço máximo.`,
        },
        { status: 400 }
      );
    }

    const existing = runtime.settings.customSupplierProducts || [];
    const baseList = body.replaceSameSource
      ? existing.filter((p) => p.fonte !== "dhgate")
      : existing;

    const existingIds = new Set(baseList.map((p) => p.id));
    const novos = result.itens.filter((p) => !existingIds.has(p.id));
    const merged = [...novos, ...baseList].slice(0, 200);

    const saved = await saveManagerSettings({
      customSupplierProducts: merged,
      enableDhgateCatalog: true,
    });

    revalidatePath("/");
    revalidatePath("/api/produtos");

    const { dhgateAuth: _hidden, ...safeSettings } = saved.settings;
    void _hidden;

    return NextResponse.json({
      ok: true,
      importados: novos.length,
      totalLidos: result.totalLidos,
      totalBloqueados: result.totalBloqueados,
      formato: result.formato,
      settings: safeSettings,
      mensagem: `${novos.length} produtos da DHgate (${result.formato.toUpperCase()}) importados e publicados na vitrine!`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao importar produtos da DHgate.",
      },
      { status: 500 }
    );
  }
}
