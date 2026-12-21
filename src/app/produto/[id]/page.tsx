import { notFound } from "next/navigation";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { getCJProductById } from "@/lib/cj-client";
import { getServerConfig } from "@/lib/config";
import { getDemoProductById } from "@/lib/demo-catalog";
import type { Product } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);

  let product: Product | null = getDemoProductById(decodedId) ?? null;

  if (!product) {
    const cfg = getServerConfig();
    if (cfg.cjConfigured) {
      try {
        product = await getCJProductById(decodedId);
      } catch {
        product = null;
      }
    }
  }

  if (!product) {
    notFound();
  }

  return <ProductDetailClient product={product} />;
}
