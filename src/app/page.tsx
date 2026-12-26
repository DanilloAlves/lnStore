import { StorefrontClient } from "@/components/StorefrontClient";
import { getUnifiedCatalog } from "@/lib/catalog";
import { getServerConfig } from "@/lib/config";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cfg = getServerConfig();
  const runtime = await getEffectiveStoreRuntime();
  const catalog = await getUnifiedCatalog({ runtime, page: 1, size: 48 });
  const paymentOptions = getPublicPaymentOptions(runtime);

  return (
    <StorefrontClient
      initialProducts={catalog.produtos}
      initialFonte={catalog.fonte}
      initialFontesAtivas={catalog.fontesAtivas}
      initialCjConfigurada={cfg.cjConfigured}
      initialAviso={catalog.aviso}
      paymentOptions={paymentOptions}
    />
  );
}
