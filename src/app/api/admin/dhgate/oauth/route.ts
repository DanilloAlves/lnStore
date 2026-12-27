import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  exchangeDhgateAuthCode,
  getDhgatePublicStatus,
  refreshDhgateAccessToken,
} from "@/lib/dhgate-client";
import { getManagerSettings, saveManagerSettings } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: "exchange" | "refresh" | "disconnect";
      code?: string;
    };
    const action = body.action || "exchange";

    if (action === "disconnect") {
      const saved = await saveManagerSettings({ dhgateAuth: null });
      return NextResponse.json({
        ok: true,
        dhgateStatus: getDhgatePublicStatus(saved.settings.dhgateAuth),
        mensagem: "Conta DHgate desconectada com sucesso.",
      });
    }

    if (action === "refresh") {
      const current = await getManagerSettings(true);
      if (!current.dhgateAuth?.refreshToken) {
        return NextResponse.json(
          { error: "Nenhum Refresh Token DHgate salvo. Autorize novamente no Passo 2." },
          { status: 400 }
        );
      }
      const tokens = await refreshDhgateAccessToken(current.dhgateAuth.refreshToken);
      const saved = await saveManagerSettings({ dhgateAuth: tokens });
      return NextResponse.json({
        ok: true,
        dhgateStatus: getDhgatePublicStatus(saved.settings.dhgateAuth),
        mensagem: "Token DHgate renovado com sucesso!",
      });
    }

    const code = String(body.code || "").trim();
    if (!code) {
      return NextResponse.json(
        { error: "Cole o Authorization Code (ou a URL completa de retorno do Passo 2)." },
        { status: 400 }
      );
    }

    const tokens = await exchangeDhgateAuthCode(code);
    const saved = await saveManagerSettings({ dhgateAuth: tokens });

    return NextResponse.json({
      ok: true,
      dhgateStatus: getDhgatePublicStatus(saved.settings.dhgateAuth),
      mensagem:
        "DHgate Affiliate API conectada com sucesso! O Access Token será renovado automaticamente.",
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao autenticar na DHgate Affiliate API.",
      },
      { status: 400 }
    );
  }
}
