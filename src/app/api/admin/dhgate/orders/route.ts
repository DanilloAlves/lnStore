import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  fetchDhgateAffiliateOrderDetail,
  fetchDhgateAffiliateOrders,
  getDhgatePublicStatus,
  refreshDhgateAccessToken,
} from "@/lib/dhgate-client";
import { getEffectiveStoreRuntime, saveManagerSettings } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const runtime = await getEffectiveStoreRuntime({ forceReloadSettings: true });
    let auth = runtime.settings.dhgateAuth;
    if (!auth?.accessToken) {
      return NextResponse.json(
        {
          error:
            "DHgate ainda não foi autorizada. Conclua o Passo 2 (Autorizar na DHgate) e cole o code para gerar o token.",
        },
        { status: 400 }
      );
    }

    // Renova automaticamente se faltar menos de 4 horas para expirar
    const expiresMs = auth.expiresAt ? new Date(auth.expiresAt).getTime() : 0;
    if (auth.refreshToken && (!expiresMs || expiresMs - Date.now() < 4 * 60 * 60 * 1000)) {
      try {
        const refreshed = await refreshDhgateAccessToken(auth.refreshToken);
        const saved = await saveManagerSettings({ dhgateAuth: refreshed });
        auth = saved.settings.dhgateAuth || refreshed;
      } catch {
        // se ainda não expirou, tenta usar o token atual
        if (expiresMs && Date.now() >= expiresMs) {
          throw new Error(
            "Token DHgate expirado e falha na renovação automática. Refaça o Passo 2 para autorizar novamente."
          );
        }
      }
    }

    const { searchParams } = new URL(req.url);
    const orderNumber = searchParams.get("orderNumber")?.trim() || "";
    const days = Number(searchParams.get("days") || "30");
    const pageNum = Number(searchParams.get("pageNum") || "1");

    if (orderNumber) {
      const detail = await fetchDhgateAffiliateOrderDetail({
        accessToken: auth.accessToken,
        orderNumber,
      });
      return NextResponse.json({
        ok: true,
        orders: detail ? [detail] : [],
        pageTotal: detail ? 1 : 0,
        usdRate: runtime.exchangeRate.cotacaoEfetiva,
        dhgateStatus: getDhgatePublicStatus(auth),
      });
    }

    const result = await fetchDhgateAffiliateOrders({
      accessToken: auth.accessToken,
      days,
      pageNum,
      pageSize: 25,
    });

    const totalCommissionEstUsd = result.orders.reduce(
      (sum, o) => sum + (Number(o.commissionTotalEst) || 0),
      0
    );
    const totalCommissionConUsd = result.orders.reduce(
      (sum, o) => sum + (Number(o.commissionTotalCon) || 0),
      0
    );

    return NextResponse.json({
      ok: true,
      ...result,
      totalCommissionEstUsd: Math.round(totalCommissionEstUsd * 100) / 100,
      totalCommissionConUsd: Math.round(totalCommissionConUsd * 100) / 100,
      usdRate: runtime.exchangeRate.cotacaoEfetiva,
      dhgateStatus: getDhgatePublicStatus(auth),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao consultar pedidos/comissões na DHgate Affiliate API.",
      },
      { status: 500 }
    );
  }
}
