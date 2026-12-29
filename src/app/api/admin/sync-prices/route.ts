import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { syncSavedAdmitadFeeds } from "@/lib/admitad-sync";
import { syncCustomProductsPrices } from "@/lib/price-sync";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      productId?: string;
      onlyActive?: boolean;
    };

    const productId = body.productId ? String(body.productId).trim() : undefined;

    // Se for sincronização geral, atualiza primeiro os Product Feeds salvos da Admitad
    const admitadSummary = !productId ? await syncSavedAdmitadFeeds() : null;

    const summary = await syncCustomProductsPrices({
      productId,
      onlyActive: body.onlyActive !== false,
    });

    revalidatePath("/");
    revalidatePath("/api/produtos");
    revalidatePath("/produto/[id]", "page");

    return NextResponse.json({
      ok: true,
      ...summary,
      admitadFeeds: admitadSummary
        ? {
            feedsVerificados: admitadSummary.feedsVerificados,
            precosAtualizados: admitadSummary.precosAtualizados,
            novosProdutos: admitadSummary.novosProdutos,
            pausadosSemEstoque: admitadSummary.pausadosSemEstoque,
          }
        : undefined,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao sincronizar preços dos produtos.",
      },
      { status: 500 }
    );
  }
}
