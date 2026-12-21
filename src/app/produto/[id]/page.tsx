import { notFound } from "next/navigation";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { getUnifiedProductById } from "@/lib/catalog";
import {
  getEffectiveStoreRuntime,
  getPublicPaymentOptions,
} from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const runtime = await getEffectiveStoreRuntime();

  const product = await getUnifiedProductById(decodedId, runtime);
  if (!product) {
    notFound();
  }

  return (
    <ProductDetailClient
      product={product}
      paymentOptions={getPublicPaymentOptions(runtime)}
    />
  );
}
