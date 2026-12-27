import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { is1688Configured } from "@/lib/1688-client";
import { isAdminAuthenticated, getAdminPasswordConfig } from "@/lib/admin-auth";
import { isAliExpressConfigured } from "@/lib/aliexpress-client";
import { isBanggoodConfigured } from "@/lib/banggood-client";
import { getServerConfig } from "@/lib/config";
import { getDhgatePublicStatus } from "@/lib/dhgate-client";
import { isMercadoPagoConfigured } from "@/lib/mercadopago";
import { isShopeeConfigured } from "@/lib/shopee-client";
import {
  getEffectiveStoreRuntime,
  saveManagerSettings,
  type ManagerSettings,
} from "@/lib/store-settings";

export async function GET(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const refreshRate = searchParams.get("refreshRate") === "1";

  const runtime = await getEffectiveStoreRuntime({
    forceRefreshRate: refreshRate,
    forceReloadSettings: true,
  });
  const serverCfg = getServerConfig();
  const { isDefaultPassword } = getAdminPasswordConfig();

  const dhgateStatus = getDhgatePublicStatus(runtime.settings.dhgateAuth);
  const { dhgateAuth: _hiddenAuth, ...safeSettings } = runtime.settings;
  void _hiddenAuth;

  return NextResponse.json({
    settings: safeSettings,
    exchangeRate: runtime.exchangeRate,
    storageBackend: runtime.storageBackend,
    isVercelWithoutPersistentStorage: runtime.isVercelWithoutPersistentStorage,
    cjConfigured: serverCfg.cjConfigured,
    mercadoPagoConfigured: isMercadoPagoConfigured(),
    shopeeConfigured: isShopeeConfigured(),
    aliexpressConfigured: isAliExpressConfigured(),
    dhgateStatus,
    banggoodConfigured: isBanggoodConfigured(),
    api1688Configured: is1688Configured(),
    isDefaultPassword,
  });
}

export async function PUT(req: NextRequest) {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Partial<ManagerSettings>;
    const saved = await saveManagerSettings(body);
    revalidatePath("/");
    revalidatePath("/api/produtos");
    revalidatePath("/produto/[id]", "page");
    const runtime = await getEffectiveStoreRuntime({
      forceRefreshRate: true,
      forceReloadSettings: false,
    });

    const { dhgateAuth: _hiddenSavedAuth, ...safeSavedSettings } = saved.settings;
    void _hiddenSavedAuth;

    return NextResponse.json({
      ok: true,
      settings: safeSavedSettings,
      dhgateStatus: getDhgatePublicStatus(saved.settings.dhgateAuth),
      storageBackend: saved.storageBackend,
      isVercelWithoutPersistentStorage: runtime.isVercelWithoutPersistentStorage,
      exchangeRate: runtime.exchangeRate,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Erro ao salvar configurações.",
      },
      { status: 400 }
    );
  }
}
