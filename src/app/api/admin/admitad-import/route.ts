import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { importAdmitadFeed } from "@/lib/admitad-feed";
import {
  getEffectiveStoreRuntime,
  saveManagerSettings,
} from "@/lib/store-settings";

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      feedUrl?: string;
      rawContent?: string;
      lojaNome?: string;
      categoriaPadrao?: string;
      keyword?: string;
      maxPriceBrl?: number;
      limit?: number;
      substituirMesmaLoja?: boolean;
    };

    const feedUrl = String(body.feedUrl || "").trim();
    const rawContent = String(body.rawContent || "").trim();
    const lojaNome = String(body.lojaNome || "Admitad").trim();

    if (!feedUrl && !rawContent) {
      return NextResponse.json(
        { error: "Cole a URL do Product Feed XML/CSV da Admitad ou envie o arquivo." },
        { status: 400 }
      );
    }

    const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
    const result = await importAdmitadFeed({
      feedUrl: feedUrl || undefined,
      rawContent: rawContent || undefined,
      lojaNome,
      categoriaPadrao: body.categoriaPadrao,
      keyword: body.keyword,
      maxPriceBrl: body.maxPriceBrl ? Number(body.maxPriceBrl) : undefined,
      limit: body.limit ? Number(body.limit) : 24,
      runtime,
    });

    if (result.itens.length === 0) {
      return NextResponse.json(
        {
          error: `Nenhum produto válido encontrado no feed (${result.totalLidos} lidos, ${result.totalBloqueados} bloqueados pelo filtro de conteúdo). Tente remover o filtro de palavra-chave ou aumentar o preço máximo.`,
        },
        { status: 400 }
      );
    }

    const existing = runtime.settings.customSupplierProducts || [];
    const baseList = body.substituirMesmaLoja
      ? existing.filter(
          (p) =>
            !(
              p.fonte === "admitad" &&
              (p.fornecedorLabel || "").toLowerCase() === lojaNome.toLowerCase()
            )
        )
      : existing;

    const existingIds = new Set(baseList.map((p) => p.id));
    const novos = result.itens.filter((p) => !existingIds.has(p.id));
    const mergedProducts = [...novos, ...baseList].slice(0, 200);

    const saved = await saveManagerSettings({
      customSupplierProducts: mergedProducts,
    });
    revalidatePath("/");
    revalidatePath("/api/produtos");

    return NextResponse.json({
      ok: true,
      importados: novos.length,
      totalLidos: result.totalLidos,
      totalBloqueados: result.totalBloqueados,
      formato: result.formato,
      settings: saved.settings,
      storageBackend: saved.storageBackend,
      mensagem: `${novos.length} produtos da ${lojaNome} (Admitad ${result.formato.toUpperCase()}) importados e publicados na vitrine!`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao importar Product Feed da Admitad.",
      },
      { status: 500 }
    );
  }
}
