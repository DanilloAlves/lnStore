import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { syncSavedAdmitadFeeds } from "@/lib/admitad-sync";
import { refreshDhgateAccessToken } from "@/lib/dhgate-client";
import { syncCustomProductsPrices } from "@/lib/price-sync";
import { getManagerSettings, saveManagerSettings } from "@/lib/store-settings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  const isVercelCronHeader = req.headers.get("x-vercel-cron") === "1";

  if (cronSecret) {
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }
  } else if (process.env.VERCEL === "1" && !isVercelCronHeader) {
    return NextResponse.json({ error: "Acesso restrito ao agendador." }, { status: 401 });
  }

  const settings = await getManagerSettings(true);

  // Renova automaticamente o token OAuth2 da DHgate antes de vencer (válido 30 dias)
  let dhgateTokenRefreshed = false;
  if (settings.dhgateAuth?.refreshToken) {
    const expiresMs = settings.dhgateAuth.expiresAt
      ? new Date(settings.dhgateAuth.expiresAt).getTime()
      : 0;
    if (!expiresMs || expiresMs - Date.now() < 12 * 60 * 60 * 1000) {
      try {
        const refreshed = await refreshDhgateAccessToken(settings.dhgateAuth.refreshToken);
        await saveManagerSettings({ dhgateAuth: refreshed });
        dhgateTokenRefreshed = true;
      } catch {
        // segue execução normal da sincronização de preços
      }
    }
  }

  if (settings.autoPriceSyncEnabled === false) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      dhgateTokenRefreshed,
      motivo: "Sincronização automática diária está desativada no painel /admin.",
    });
  }

  // 1. Re-sincroniza os Product Feeds XML/CSV salvos da Admitad (Geekbuying / Alibaba / etc.)
  const admitadSummary = await syncSavedAdmitadFeeds();

  // 2. Sincroniza preços dos demais produtos (Shopee Open API, links diretos, etc.)
  const summary = await syncCustomProductsPrices({ onlyActive: true });

  revalidatePath("/");
  revalidatePath("/api/produtos");
  revalidatePath("/produto/[id]", "page");

  return NextResponse.json({
    ok: true,
    dhgateTokenRefreshed,
    admitadFeeds: {
      feedsVerificados: admitadSummary.feedsVerificados,
      precosAtualizados: admitadSummary.precosAtualizados,
      novosProdutos: admitadSummary.novosProdutos,
      pausadosSemEstoque: admitadSummary.pausadosSemEstoque,
      erros: admitadSummary.erros,
    },
    totalVerificados: summary.totalVerificados,
    atualizados: summary.atualizados,
    semAlteracao: summary.semAlteracao,
    bloqueados: summary.bloqueados,
    semLink: summary.semLink,
    executadoEm: summary.executadoEm,
  });
}
