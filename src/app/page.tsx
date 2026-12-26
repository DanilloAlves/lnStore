import { StorefrontClient } from "@/components/StorefrontClient";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getUnifiedCatalog } from "@/lib/catalog";
import { getServerConfig } from "@/lib/config";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cfg = getServerConfig();
  const [runtime, isAdmin] = await Promise.all([
    getEffectiveStoreRuntime(),
    isAdminAuthenticated(),
  ]);
  const catalog = await getUnifiedCatalog({ runtime, page: 1, size: 24 });
  const paymentOptions = getPublicPaymentOptions(runtime);
  const editableProductIds = isAdmin
    ? runtime.settings.customSupplierProducts.map((p) => p.id)
    : [];

  return (
    <StorefrontClient
      initialProducts={catalog.produtos}
      initialFonte={catalog.fonte}
      initialFontesAtivas={catalog.fontesAtivas}
      initialCjConfigurada={cfg.cjConfigured}
      initialAviso={catalog.aviso}
      paymentOptions={paymentOptions}
      isAdmin={isAdmin}
      editableProductIds={editableProductIds}
    />
  );
}
