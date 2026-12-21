import { StorefrontClient } from "@/components/StorefrontClient";
import { searchCJProducts } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getDemoProducts } from "@/lib/demo-catalog";
import { getEffectiveStoreRuntime } from "@/lib/store-settings";
import type { CatalogSource, Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cfg = getServerConfig();
  const runtime = await getEffectiveStoreRuntime();
  let produtos: Product[] = [];
  let fonte: CatalogSource = "demo";
  let aviso: string | undefined;

  if (cfg.cjConfigured) {
    try {
      const cjProducts = await searchCJProducts({ page: 1, size: 12, runtime });
      if (cjProducts.length > 0) {
        produtos = cjProducts;
        fonte = "cj";
      }
    } catch (err) {
      aviso =
        err instanceof Error
          ? `CJ API indisponível no momento (${err.message}). Exibindo catálogo local.`
          : "CJ API indisponível no momento. Exibindo catálogo local.";
    }
  }

  if (produtos.length === 0) {
    produtos = getDemoProducts(runtime);
    fonte = "demo";
  }

  return (
    <StorefrontClient
      initialProducts={produtos}
      initialFonte={fonte}
      initialCjConfigurada={cfg.cjConfigured}
      initialAviso={aviso}
    />
  );
}
