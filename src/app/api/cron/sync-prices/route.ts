import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { syncCustomProductsPrices } from "@/lib/price-sync";
import { getManagerSettings } from "@/lib/store-settings";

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
  if (settings.autoPriceSyncEnabled === false) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      motivo: "Sincronização automática diária está desativada no painel /admin.",
    });
  }

  const summary = await syncCustomProductsPrices({ onlyActive: true });

  revalidatePath("/");
  revalidatePath("/api/produtos");
  revalidatePath("/produto/[id]", "page");

  return NextResponse.json({
    ok: true,
    totalVerificados: summary.totalVerificados,
    atualizados: summary.atualizados,
    semAlteracao: summary.semAlteracao,
    bloqueados: summary.bloqueados,
    semLink: summary.semLink,
    executadoEm: summary.executadoEm,
  });
}
